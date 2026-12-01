// MOCKED — in-memory store used in AI Studio runtime (data resets on container sleep)
let db: any;
try {
  console.warn('[AI Studio] Database not connected — using in-memory CMS store');
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: any) => d?.data ?? {},
    update: async (d: any) => d?.data ?? {},
    delete: async () => ({})
  };
  db = new Proxy(
    {},
    {
      get: (_, prop) =>
        prop === 'query' ? new Proxy({}, { get: () => noOp }) : async () => []
    }
  );
} catch {
  db = {};
}
export { db };
