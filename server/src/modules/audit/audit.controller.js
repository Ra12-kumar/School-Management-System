import * as service from './audit.service.js';

export async function list(req, res) {
  res.json(await service.list(req.auth, req.valid.query));
}
