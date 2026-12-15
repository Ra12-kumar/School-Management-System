import * as service from './parents.service.js';

export async function list(req, res) {
  res.json(await service.list(req.auth, req.valid.query));
}
export async function create(req, res) {
  res.status(201).json(await service.create(req.auth, req.valid.body));
}
export async function setLinks(req, res) {
  await service.setLinks(req.auth, req.valid.params.id, req.valid.body);
  res.status(204).end();
}
export async function ownPreferences(req, res) {
  res.json((await service.ownPreferences(req.auth)) ?? {});
}
export async function savePreferences(req, res) {
  res.json(await service.savePreferences(req.auth, req.valid.body));
}
