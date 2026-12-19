import path from "node:path";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import {
  createSession,
  destroySession,
  loadSession,
} from "./auth/session.js";
import {
  requireAuth,
  requirePartnerApiKey,
  requireRole,
} from "./auth/middleware.js";
import {
  createParticipant,
  findUserByEmail,
  isUniqueViolation,
  isValidEmail,
  normalizeEmail,
} from "./auth/users.js";
import { verifyPassword } from "./lib/password.js";
import { registerCancellationRoutes } from "./cancellation/routes.js";
import { registerCheckinRoutes } from "./checkin/routes.js";
import { registerEventRoutes } from "./events/routes.js";
import { registerPurchaseRoutes } from "./purchases/routes.js";

function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}

function renderForm(
  res: Response,
  view: "login" | "register",
  options: {
    status?: number;
    error?: string;
    values?: Record<string, string>;
    currentUser?: Request["currentUser"];
  },
): void {
  res.status(options.status ?? 200).render(view, {
    title: view === "login" ? "Entrar" : "Cadastrar",
    error: options.error ?? null,
    values: options.values ?? {},
    currentUser: options.currentUser ?? null,
  });
}

export function createApp() {
  const app = express();
  app.set("view engine", "ejs");
  app.set("views", path.resolve(process.cwd(), "views"));
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());

  app.use(
    asyncHandler(async (req, res, next) => {
      await loadSession(req);
      res.locals.currentUser = req.currentUser ?? null;
      next();
    }),
  );

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.get("/register", (req, res) => {
    if (req.currentUser) {
      res.redirect("/");
      return;
    }
    renderForm(res, "register", { currentUser: req.currentUser });
  });

  app.post(
    "/register",
    asyncHandler(async (req, res) => {
      const name = String(req.body?.name ?? "").trim();
      const email = String(req.body?.email ?? "").trim();
      const password = String(req.body?.password ?? "");
      const values = { name, email };

      if (!name || !email || !password) {
        renderForm(res, "register", {
          status: 400,
          error: "Preencha nome, e-mail e senha.",
          values,
        });
        return;
      }
      if (!isValidEmail(email)) {
        renderForm(res, "register", {
          status: 400,
          error: "Informe um e-mail válido.",
          values,
        });
        return;
      }

      const existing = await findUserByEmail(email);
      if (existing) {
        renderForm(res, "register", {
          status: 409,
          error: "Este e-mail já está cadastrado.",
          values,
        });
        return;
      }

      try {
        const user = await createParticipant({ name, email, password });
        await createSession(res, user.id);
        res.redirect("/");
      } catch (error) {
        if (isUniqueViolation(error)) {
          renderForm(res, "register", {
            status: 409,
            error: "Este e-mail já está cadastrado.",
            values,
          });
          return;
        }
        throw error;
      }
    }),
  );

  app.get("/login", (req, res) => {
    if (req.currentUser) {
      res.redirect(req.currentUser.role === "organizer" ? "/organizer" : "/");
      return;
    }
    renderForm(res, "login", { currentUser: req.currentUser });
  });

  app.post(
    "/login",
    asyncHandler(async (req, res) => {
      const email = String(req.body?.email ?? "").trim();
      const password = String(req.body?.password ?? "");
      const values = { email };

      if (!email || !password || !isValidEmail(email)) {
        renderForm(res, "login", {
          status: 400,
          error: "Informe e-mail e senha válidos.",
          values,
        });
        return;
      }

      const user = await findUserByEmail(normalizeEmail(email));
      if (!user || !(await verifyPassword(password, user.password_hash))) {
        renderForm(res, "login", {
          status: 401,
          error: "E-mail ou senha inválidos.",
          values,
        });
        return;
      }

      await createSession(res, user.id);
      res.redirect(user.role === "organizer" ? "/organizer" : "/");
    }),
  );

  app.post(
    "/logout",
    asyncHandler(async (req, res) => {
      await destroySession(req, res);
      res.redirect("/");
    }),
  );

  app.use("/organizer", requireAuth, requireRole("organizer"));

  app.get("/organizer", (req, res) => {
    res.render("organizer/home", {
      title: "Área do organizador",
      currentUser: req.currentUser ?? null,
    });
  });

  app.use("/api/partner", requirePartnerApiKey);

  registerEventRoutes(app);
  registerPurchaseRoutes(app);
  registerCheckinRoutes(app);
  registerCancellationRoutes(app);

  app.use((req, res) => {
    if (req.path.startsWith("/api/")) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    res.status(404).render("not-found", {
      title: "Página não encontrada",
      currentUser: req.currentUser ?? null,
    });
  });

  app.use(
    (
      error: unknown,
      req: Request,
      res: Response,
      _next: NextFunction,
    ): void => {
      console.error(error);
      if (req.path.startsWith("/api/")) {
        res.status(500).json({ error: "internal_error" });
        return;
      }
      res.status(500).render("error", {
        title: "Erro",
        currentUser: req.currentUser ?? null,
      });
    },
  );

  return app;
}
