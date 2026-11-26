import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/opac",
      disallow: ["/dashboard", "/scan", "/catalog", "/circulation", "/labels", "/settings", "/login", "/reset-password", "/forgot-password", "/api/", "/auth/"],
    },
  };
}
