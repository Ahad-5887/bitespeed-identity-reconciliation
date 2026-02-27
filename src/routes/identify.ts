import { Router, Request, Response } from "express";
import { getDb } from "../db";
import { IdentityService } from "../services/identityService";
import { IdentifyRequest } from "../models/contact";

export const identifyRouter = Router();

identifyRouter.post("/", (req: Request, res: Response) => {
  try {
    const { email, phoneNumber }: IdentifyRequest = req.body;

    if (email === undefined && phoneNumber === undefined) {
      res.status(400).json({
        error: "At least one of 'email' or 'phoneNumber' must be provided.",
      });
      return;
    }

    const service = new IdentityService(getDb());
    const result = service.identify(email, phoneNumber);

    res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";

    if (
      message.includes("At least one") ||
      message.includes("must be provided")
    ) {
      res.status(400).json({ error: message });
      return;
    }

    console.error("[/identify] Error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});
