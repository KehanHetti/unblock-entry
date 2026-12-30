import type { NextConfig } from 'next';
const config: NextConfig = { serverExternalPackages: ['pg', 'exceljs', '@electric-sql/pglite'], devIndicators: false, agentRules: false };
export default config;
