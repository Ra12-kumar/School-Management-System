// Parsed input is placed on req.valid. Unknown body fields are dropped by the schemas.
export const validate = (schemas) => {
  const { body, query, params } = schemas;
  return Object.assign(
    (req, _res, next) => {
      req.valid = {
        body: body?.parse(req.body ?? {}),
        query: query?.parse(req.query),
        params: params?.parse(req.params),
      };
      next();
    },
    { schemas },
  );
};
