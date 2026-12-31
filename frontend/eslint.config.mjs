import next from "eslint-config-next";
import ts from "eslint-config-next/typescript";

const config = [...next, ...ts, { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "public/sw.js"] }];
export default config;
