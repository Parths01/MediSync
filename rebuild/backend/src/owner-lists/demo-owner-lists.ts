import { Router } from "express";
import { current, requireAuth } from "../accounts/auth.js";
import { send } from "../http/errors.js";
import { getPrivateOwnerList } from "./service.js";

export const demoOwnerLists = Router();
demoOwnerLists.use(requireAuth);
demoOwnerLists.get("/", async (req, res) => {
  const u = current(req, "patient");
  send(res, await getPrivateOwnerList(u, req.query));
});
