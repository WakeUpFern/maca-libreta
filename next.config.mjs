/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // Los prompts en src/core/agent/comportamiento/*.md se leen con fs desde process.cwd().
  outputFileTracingIncludes: {
    "/**": ["./src/core/agent/comportamiento/*.md"],
  },
};

export default nextConfig;
