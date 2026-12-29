import { CollectionType, ContentStatus, getContentItems } from "@workspace/cms";
import { config } from "@workspace/i18n";

import { appConfig } from "~/config/app";
import { pathsConfig } from "~/config/paths";
import { getAlternateLanguages } from "~/lib/seo/structured-data";

import type { MetadataRoute } from "next";

// The same addresses the pages give as their own (lib/metadata.ts).
const getEntry = (path: string) => {
  const languages = getAlternateLanguages({
    path,
    url: appConfig.url,
    locales: config.locales,
    defaultLocale: appConfig.locale,
  });

  return {
    url: languages[appConfig.locale] ?? appConfig.url,
    alternates: { languages },
  };
};

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      ...getEntry(pathsConfig.index),
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      ...getEntry(pathsConfig.marketing.pricing),
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      ...getEntry(pathsConfig.marketing.contact),
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      ...getEntry(pathsConfig.marketing.safety),
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      ...getEntry(pathsConfig.marketing.blog.index),
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    ...getContentItems({
      collection: CollectionType.BLOG,
      status: ContentStatus.PUBLISHED,
      locale: appConfig.locale,
    }).items.map<MetadataRoute.Sitemap[number]>((post) =>
      Object.assign({}, getEntry(pathsConfig.marketing.blog.post(post.slug)), {
        lastModified: new Date(post.lastModifiedAt),
        changeFrequency: "monthly" as const,
        priority: 0.6,
      }),
    ),
    ...getContentItems({
      collection: CollectionType.LEGAL,
      locale: appConfig.locale,
    }).items.map<MetadataRoute.Sitemap[number]>((post) =>
      Object.assign({}, getEntry(pathsConfig.marketing.legal(post.slug)), {
        lastModified: new Date(post.lastModifiedAt),
        changeFrequency: "yearly" as const,
        priority: 0.5,
      }),
    ),
  ];
}
