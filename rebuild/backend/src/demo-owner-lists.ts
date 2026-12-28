import { Router } from "express";
import { current, requireAuth } from "./auth.js";
import { send } from "./errors.js";
import { getPrivateOwnerList } from "./owner-lists/service.js";

export const demoOwnerLists = Router();
demoOwnerLists.use(requireAuth);
demoOwnerLists.get("/", async (req, res) => {
  const u = current(req, "patient");
  send(res, await getPrivateOwnerList(u, req.query));
});
