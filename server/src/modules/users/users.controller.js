import * as service from './users.service.js';

export async function list(req, res) {
  res.json(await service.list(req.auth, req.valid.query));
}
export async function get(req, res) {
  res.json(await service.get(req.auth, req.valid.params.id));
}
export async function create(req, res) {
  res.status(201).json(await service.create(req.auth, req.valid.body));
}
export async function update(req, res) {
  res.json(await service.update(req.auth, req.valid.params.id, req.valid.body));
}
export async function passwordLink(req, res) {
  res.status(201).json(await service.passwordLink(req.auth, req.valid.params.id));
}
