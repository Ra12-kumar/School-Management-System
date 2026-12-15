import * as service from './tenants.service.js';

export async function getProfile(req, res) {
  res.json(await service.getProfile(req.auth));
}
export async function updateProfile(req, res) {
  res.json(await service.updateProfile(req.auth, req.valid.body));
}
export async function overview(req, res) {
  res.json(await service.overview(req.auth));
}
