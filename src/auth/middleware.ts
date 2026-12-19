import type { NextFunction, Request, Response } from "express";
import { config } from "../config.js";
import type { UserRole } from "./users.js";

export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.currentUser) {
    res.redirect("/login");
    return;
  }
  next();
}

export function requireRole(role: UserRole) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.currentUser) {
      res.redirect("/login");
      return;
    }
    if (req.currentUser.role !== role) {
      res.status(403).render("forbidden", {
        title: "Acesso negado",
        currentUser: req.currentUser,
      });
      return;
    }
    next();
  };
}

export function requirePartnerApiKey(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const apiKey = req.header("X-Api-Key");
  if (!apiKey || apiKey !== config.partnerApiKey) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  next();
}
