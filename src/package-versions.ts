export const packageVersions = {
  dependencies: {
    "@prisma/adapter-pg": "7.10.1",
    "@prisma/client": "7.10.1",
    argon2: "0.45.2",
    cors: "2.8.6",
    dotenv: "17.4.2",
    express: "5.3.0",
    helmet: "8.3.0",
    jsonwebtoken: "9.0.3",
    pg: "8.23.1",
    zod: "4.6.7",
  },
  devDependencies: {
    "@prisma/config": "7.10.1",
    "@types/bun": "1.3.14",
    "@types/cors": "2.8.19",
    "@types/express": "5.0.6",
    "@types/jsonwebtoken": "9.0.10",
    "@types/node": "25.9.13",
    "@types/pg": "8.23.1",
    concurrently: "9.2.5",
    prisma: "7.10.1",
    typescript: "6.0.3",
  },
} as const;

// Pin transitive effect above GHSA-7589-6fvf-x4pw (<=3.22.0) while keeping Prisma on 7.x.
export const packageOverrides: Record<string, string> = {
  effect: "3.22.5",
};

// Updated deliberately with each release; scaffolding never queries npm.
const extraVersions: Record<string, string> = {
  react: "19.3.1",
  "react-dom": "19.3.1",
  vue: "3.5.46",
  tailwindcss: "4.3.5",
  vite: "8.4.0",
  "@vitejs/plugin-react": "6.3.0",
  "@vitejs/plugin-vue": "6.0.11",
  "@tailwindcss/vite": "4.3.5",
  "@types/react": "19.3.3",
  "@types/react-dom": "19.3.0",
  "@vue/compiler-sfc": "3.5.46",
  "vue-tsc": "3.3.14",
  "@clerk/react": "6.19.7",
  "@clerk/vue": "2.5.29",
  "@clerk/express": "2.1.99",
  "@clerk/backend": "3.33.1",
  "@clerk/nextjs": "7.10.10",
  "@supabase/supabase-js": "2.119.2",
  hono: "4.13.23",
  "@hono/node-server": "2.1.11",
  elysia: "1.4.32",
  "@elysiajs/cors": "1.4.3",
  "elysia-helmet": "3.1.0",
  next: "16.4.6",
  eslint: "9.39.5",
  "eslint-config-next": "16.4.6",
  bcryptjs: "2.4.3",
  "@types/bcryptjs": "2.4.6",
  ioredis: "5.11.1",
  "@upstash/redis": "1.41.1",
};

export function resolvePackageVersions(packageNames: string[]): Record<string, string> {
  const bundled: Record<string, string> = {
    ...packageVersions.dependencies,
    ...packageVersions.devDependencies,
    ...extraVersions,
  };
  return Object.fromEntries(packageNames.map((name) => {
    const version = bundled[name];
    if (!version) throw new Error(`No bundled package version for ${name}`);
    return [name, version];
  }));
}
