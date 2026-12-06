import { Router } from "express";
import { verifySolanaAddress } from "../clients/solanaRpc.js";

export const solanaRouter = Router();

solanaRouter.get("/verify/:address", async (req, res) => {
  const { address } = req.params;
  const kind = req.query.kind === "pool" ? "pool" : "mint";
  const result = await verifySolanaAddress(address, kind);
  res.json(result);
});
