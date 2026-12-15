import * as service from './roles.service.js';

export async function list(req, res) {
  res.json({ items: await service.list(req.auth) });
}
export async function permissions(req, res) {
  res.json({ items: await service.permissions(req.auth) });
}
export async function create(req, res) {
  res.status(201).json(await service.create(req.auth, req.valid.body));
}
export async function update(req, res) {
  res.json(await service.update(req.auth, req.valid.params.id, req.valid.body));
}
export async function remove(req, res) {
  await service.remove(req.auth, req.valid.params.id);
  res.status(204).end();
}
