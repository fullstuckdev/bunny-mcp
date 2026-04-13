#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// ── Config ──────────────────────────────────────────────────────────────────

const API_BASE = "https://api.bunny.net";
const STREAM_BASE = "https://video.bunnycdn.com";
const API_KEY = process.env.BUNNY_API_KEY ?? "";
const STREAM_API_KEY = process.env.BUNNY_STREAM_API_KEY ?? "";

// Storage regions → base URLs
const STORAGE_REGIONS: Record<string, string> = {
  de: "https://storage.bunnycdn.com",
  ny: "https://ny.storage.bunnycdn.com",
  la: "https://la.storage.bunnycdn.com",
  sg: "https://sg.storage.bunnycdn.com",
  se: "https://se.storage.bunnycdn.com",
  br: "https://br.storage.bunnycdn.com",
  jh: "https://jh.storage.bunnycdn.com",
  syd: "https://syd.storage.bunnycdn.com",
};

// ── Helpers ─────────────────────────────────────────────────────────────────

async function apiCall(
  base: string,
  path: string,
  opts: {
    method?: string;
    key?: string;
    body?: unknown;
    rawBody?: Uint8Array;
    contentType?: string;
  } = {}
): Promise<unknown> {
  const { method = "GET", key = API_KEY, body, rawBody, contentType } = opts;
  const headers: Record<string, string> = { AccessKey: key, accept: "application/json" };

  let reqBody: BodyInit | undefined;
  if (rawBody) {
    headers["content-type"] = contentType ?? "application/octet-stream";
    reqBody = rawBody as unknown as BodyInit;
  } else if (body !== undefined) {
    headers["content-type"] = "application/json";
    reqBody = JSON.stringify(body);
  }

  const res = await fetch(`${base}${path}`, { method, headers, body: reqBody });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Bunny API ${method} ${path} → ${res.status}: ${text}`);
  }

  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("json")) return res.json();
  return res.text();
}

function json(data: unknown): { content: Array<{ type: "text"; text: string }> } {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

// ── Server ──────────────────────────────────────────────────────────────────

const server = new McpServer({
  name: "bunny-mcp",
  version: "1.0.0",
});

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  STREAM / VIDEO API                                                      ║
// ╚══════════════════════════════════════════════════════════════════════════╝

server.tool(
  "stream_list_videos",
  "List videos in a Bunny Stream library",
  {
    libraryId: z.string().describe("Stream library ID"),
    page: z.number().optional().describe("Page number (default 1)"),
    itemsPerPage: z.number().optional().describe("Items per page (default 100)"),
    search: z.string().optional().describe("Search query"),
    orderBy: z.string().optional().describe("Order by field (e.g. date, title)"),
  },
  async (params) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.itemsPerPage) qs.set("itemsPerPage", String(params.itemsPerPage));
    if (params.search) qs.set("search", params.search);
    if (params.orderBy) qs.set("orderBy", params.orderBy);
    const q = qs.toString();
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/videos${q ? `?${q}` : ""}`, {
      key: STREAM_API_KEY,
    });
    return json(data);
  }
);

server.tool(
  "stream_get_video",
  "Get details of a specific video",
  {
    libraryId: z.string().describe("Stream library ID"),
    videoId: z.string().describe("Video GUID"),
  },
  async (params) => {
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/videos/${params.videoId}`, {
      key: STREAM_API_KEY,
    });
    return json(data);
  }
);

server.tool(
  "stream_create_video",
  "Create a new video object in a library (returns GUID for upload)",
  {
    libraryId: z.string().describe("Stream library ID"),
    title: z.string().describe("Video title"),
    collectionId: z.string().optional().describe("Collection to add the video to"),
  },
  async (params) => {
    const body: Record<string, string> = { title: params.title };
    if (params.collectionId) body.collectionId = params.collectionId;
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/videos`, {
      method: "POST",
      key: STREAM_API_KEY,
      body,
    });
    return json(data);
  }
);

server.tool(
  "stream_update_video",
  "Update video properties (title, collection, chapters, moments)",
  {
    libraryId: z.string().describe("Stream library ID"),
    videoId: z.string().describe("Video GUID"),
    title: z.string().optional().describe("New title"),
    collectionId: z.string().optional().describe("Collection ID"),
  },
  async (params) => {
    const body: Record<string, unknown> = {};
    if (params.title) body.title = params.title;
    if (params.collectionId) body.collectionId = params.collectionId;
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/videos/${params.videoId}`, {
      method: "POST",
      key: STREAM_API_KEY,
      body,
    });
    return json(data);
  }
);

server.tool(
  "stream_delete_video",
  "Delete a video from a library",
  {
    libraryId: z.string().describe("Stream library ID"),
    videoId: z.string().describe("Video GUID"),
  },
  async (params) => {
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/videos/${params.videoId}`, {
      method: "DELETE",
      key: STREAM_API_KEY,
    });
    return json(data);
  }
);

server.tool(
  "stream_get_heatmap",
  "Get video viewer engagement heatmap data",
  {
    libraryId: z.string().describe("Stream library ID"),
    videoId: z.string().describe("Video GUID"),
  },
  async (params) => {
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/videos/${params.videoId}/heatmap`, {
      key: STREAM_API_KEY,
    });
    return json(data);
  }
);

server.tool(
  "stream_add_caption",
  "Add a caption/subtitle track to a video",
  {
    libraryId: z.string().describe("Stream library ID"),
    videoId: z.string().describe("Video GUID"),
    srclang: z.string().describe("Language code (e.g. en, id)"),
    label: z.string().describe("Display label (e.g. English, Indonesian)"),
    captionsFile: z.string().describe("Base64-encoded SRT/VTT caption file content"),
  },
  async (params) => {
    const data = await apiCall(
      STREAM_BASE,
      `/library/${params.libraryId}/videos/${params.videoId}/captions/${params.srclang}`,
      {
        method: "POST",
        key: STREAM_API_KEY,
        body: { srclang: params.srclang, label: params.label, captionsFile: params.captionsFile },
      }
    );
    return json(data);
  }
);

server.tool(
  "stream_delete_caption",
  "Remove a caption track from a video",
  {
    libraryId: z.string().describe("Stream library ID"),
    videoId: z.string().describe("Video GUID"),
    srclang: z.string().describe("Language code to remove"),
  },
  async (params) => {
    const data = await apiCall(
      STREAM_BASE,
      `/library/${params.libraryId}/videos/${params.videoId}/captions/${params.srclang}`,
      {
        method: "DELETE",
        key: STREAM_API_KEY,
      }
    );
    return json(data);
  }
);

server.tool(
  "stream_set_thumbnail",
  "Set a video thumbnail from a specific timestamp",
  {
    libraryId: z.string().describe("Stream library ID"),
    videoId: z.string().describe("Video GUID"),
    thumbnailUrl: z.string().optional().describe("URL of custom thumbnail image"),
  },
  async (params) => {
    const body: Record<string, string> = {};
    if (params.thumbnailUrl) body.thumbnailUrl = params.thumbnailUrl;
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/videos/${params.videoId}/thumbnail`, {
      method: "POST",
      key: STREAM_API_KEY,
      body,
    });
    return json(data);
  }
);

server.tool(
  "stream_reencode_video",
  "Trigger re-encoding of a video",
  {
    libraryId: z.string().describe("Stream library ID"),
    videoId: z.string().describe("Video GUID"),
  },
  async (params) => {
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/videos/${params.videoId}/reencode`, {
      method: "POST",
      key: STREAM_API_KEY,
    });
    return json(data);
  }
);

server.tool(
  "stream_list_collections",
  "List video collections in a library",
  {
    libraryId: z.string().describe("Stream library ID"),
    page: z.number().optional().describe("Page number"),
    itemsPerPage: z.number().optional().describe("Items per page"),
    search: z.string().optional().describe("Search query"),
    orderBy: z.string().optional().describe("Order by field"),
  },
  async (params) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.itemsPerPage) qs.set("itemsPerPage", String(params.itemsPerPage));
    if (params.search) qs.set("search", params.search);
    if (params.orderBy) qs.set("orderBy", params.orderBy);
    const q = qs.toString();
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/collections${q ? `?${q}` : ""}`, {
      key: STREAM_API_KEY,
    });
    return json(data);
  }
);

server.tool(
  "stream_create_collection",
  "Create a new video collection",
  {
    libraryId: z.string().describe("Stream library ID"),
    name: z.string().describe("Collection name"),
  },
  async (params) => {
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/collections`, {
      method: "POST",
      key: STREAM_API_KEY,
      body: { name: params.name },
    });
    return json(data);
  }
);

server.tool(
  "stream_delete_collection",
  "Delete a video collection",
  {
    libraryId: z.string().describe("Stream library ID"),
    collectionId: z.string().describe("Collection GUID"),
  },
  async (params) => {
    const data = await apiCall(STREAM_BASE, `/library/${params.libraryId}/collections/${params.collectionId}`, {
      method: "DELETE",
      key: STREAM_API_KEY,
    });
    return json(data);
  }
);

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  STORAGE API                                                             ║
// ╚══════════════════════════════════════════════════════════════════════════╝

server.tool(
  "storage_list_files",
  "List files and directories in a storage zone path",
  {
    storageZone: z.string().describe("Storage zone name"),
    path: z.string().optional().describe("Directory path (default: root)"),
    storagePassword: z.string().describe("Storage zone password (AccessKey)"),
    region: z.string().optional().describe("Storage region code (de, ny, la, sg, se, br, jh, syd). Default: de"),
  },
  async (params) => {
    const base = STORAGE_REGIONS[params.region ?? "de"] ?? STORAGE_REGIONS.de;
    const p = params.path ? `/${params.path}/` : "/";
    const data = await apiCall(base, `/${params.storageZone}${p}`, { key: params.storagePassword });
    return json(data);
  }
);

server.tool(
  "storage_download_file",
  "Download/read a file from storage zone (returns text content)",
  {
    storageZone: z.string().describe("Storage zone name"),
    path: z.string().describe("File path including filename"),
    storagePassword: z.string().describe("Storage zone password (AccessKey)"),
    region: z.string().optional().describe("Storage region code. Default: de"),
  },
  async (params) => {
    const base = STORAGE_REGIONS[params.region ?? "de"] ?? STORAGE_REGIONS.de;
    const data = await apiCall(base, `/${params.storageZone}/${params.path}`, { key: params.storagePassword });
    return json(data);
  }
);

server.tool(
  "storage_upload_file",
  "Upload a file to a storage zone (provide base64 content)",
  {
    storageZone: z.string().describe("Storage zone name"),
    path: z.string().describe("Destination path including filename"),
    storagePassword: z.string().describe("Storage zone password (AccessKey)"),
    contentBase64: z.string().describe("File content as base64 string"),
    region: z.string().optional().describe("Storage region code. Default: de"),
  },
  async (params) => {
    const base = STORAGE_REGIONS[params.region ?? "de"] ?? STORAGE_REGIONS.de;
    const buf = Buffer.from(params.contentBase64, "base64");
    const data = await apiCall(base, `/${params.storageZone}/${params.path}`, {
      method: "PUT",
      key: params.storagePassword,
      rawBody: buf,
    });
    return json(data);
  }
);

server.tool(
  "storage_delete_file",
  "Delete a file or directory from a storage zone",
  {
    storageZone: z.string().describe("Storage zone name"),
    path: z.string().describe("Path to file or directory to delete"),
    storagePassword: z.string().describe("Storage zone password (AccessKey)"),
    region: z.string().optional().describe("Storage region code. Default: de"),
  },
  async (params) => {
    const base = STORAGE_REGIONS[params.region ?? "de"] ?? STORAGE_REGIONS.de;
    const data = await apiCall(base, `/${params.storageZone}/${params.path}`, {
      method: "DELETE",
      key: params.storagePassword,
    });
    return json(data);
  }
);

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  PULL ZONE (CDN) API                                                     ║
// ╚══════════════════════════════════════════════════════════════════════════╝

server.tool(
  "cdn_list_pullzones",
  "List all CDN pull zones",
  {
    page: z.number().optional().describe("Page number"),
    perPage: z.number().optional().describe("Items per page"),
    search: z.string().optional().describe("Search query"),
  },
  async (params) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.perPage) qs.set("perPage", String(params.perPage));
    if (params.search) qs.set("search", params.search);
    const q = qs.toString();
    const data = await apiCall(API_BASE, `/pullzone${q ? `?${q}` : ""}`);
    return json(data);
  }
);

server.tool(
  "cdn_get_pullzone",
  "Get pull zone details by ID",
  { pullZoneId: z.string().describe("Pull zone ID") },
  async (params) => {
    const data = await apiCall(API_BASE, `/pullzone/${params.pullZoneId}`);
    return json(data);
  }
);

server.tool(
  "cdn_create_pullzone",
  "Create a new CDN pull zone",
  {
    name: z.string().describe("Pull zone name"),
    originUrl: z.string().describe("Origin server URL"),
    storageZoneId: z.number().optional().describe("Linked storage zone ID"),
    enableGeoZoneUS: z.boolean().optional().describe("Enable US zone"),
    enableGeoZoneEU: z.boolean().optional().describe("Enable EU zone"),
    enableGeoZoneASIA: z.boolean().optional().describe("Enable Asia zone"),
  },
  async (params) => {
    const data = await apiCall(API_BASE, "/pullzone", { method: "POST", body: params });
    return json(data);
  }
);

server.tool(
  "cdn_update_pullzone",
  "Update pull zone settings",
  {
    pullZoneId: z.string().describe("Pull zone ID"),
    originUrl: z.string().optional().describe("Origin URL"),
    allowedReferrers: z.array(z.string()).optional().describe("Allowed referrer domains"),
    blockedReferrers: z.array(z.string()).optional().describe("Blocked referrer domains"),
    enableCacheSlice: z.boolean().optional().describe("Enable cache slicing"),
    enableWebPVary: z.boolean().optional().describe("Enable WebP Vary header"),
  },
  async (params) => {
    const { pullZoneId, ...body } = params;
    const data = await apiCall(API_BASE, `/pullzone/${pullZoneId}`, { method: "POST", body });
    return json(data);
  }
);

server.tool(
  "cdn_delete_pullzone",
  "Delete a pull zone",
  { pullZoneId: z.string().describe("Pull zone ID") },
  async (params) => {
    const data = await apiCall(API_BASE, `/pullzone/${params.pullZoneId}`, { method: "DELETE" });
    return json(data);
  }
);

server.tool(
  "cdn_purge_cache",
  "Purge all cached content from a pull zone",
  { pullZoneId: z.string().describe("Pull zone ID") },
  async (params) => {
    const data = await apiCall(API_BASE, `/pullzone/${params.pullZoneId}/purgeCache`, { method: "POST" });
    return json(data);
  }
);

server.tool(
  "cdn_add_allowed_referer",
  "Add a domain to the pull zone's allowed referrer list",
  {
    pullZoneId: z.string().describe("Pull zone ID"),
    hostname: z.string().describe("Hostname to allow (e.g. example.com)"),
  },
  async (params) => {
    const data = await apiCall(API_BASE, `/pullzone/${params.pullZoneId}/addAllowedReferer`, {
      method: "POST",
      body: { Hostname: params.hostname },
    });
    return json(data);
  }
);

server.tool(
  "cdn_remove_allowed_referer",
  "Remove a domain from the pull zone's allowed referrer list",
  {
    pullZoneId: z.string().describe("Pull zone ID"),
    hostname: z.string().describe("Hostname to remove"),
  },
  async (params) => {
    const data = await apiCall(API_BASE, `/pullzone/${params.pullZoneId}/removeAllowedReferer`, {
      method: "POST",
      body: { Hostname: params.hostname },
    });
    return json(data);
  }
);

server.tool(
  "cdn_add_blocked_referer",
  "Add a domain to the pull zone's blocked referrer list",
  {
    pullZoneId: z.string().describe("Pull zone ID"),
    hostname: z.string().describe("Hostname to block"),
  },
  async (params) => {
    const data = await apiCall(API_BASE, `/pullzone/${params.pullZoneId}/addBlockedReferer`, {
      method: "POST",
      body: { Hostname: params.hostname },
    });
    return json(data);
  }
);

server.tool(
  "cdn_remove_blocked_referer",
  "Remove a domain from the pull zone's blocked referrer list",
  {
    pullZoneId: z.string().describe("Pull zone ID"),
    hostname: z.string().describe("Hostname to unblock"),
  },
  async (params) => {
    const data = await apiCall(API_BASE, `/pullzone/${params.pullZoneId}/removeBlockedReferer`, {
      method: "POST",
      body: { Hostname: params.hostname },
    });
    return json(data);
  }
);

// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  DNS API                                                                 ║
// ╚══════════════════════════════════════════════════════════════════════════╝

server.tool(
  "dns_list_zones",
  "List all DNS zones",
  {
    page: z.number().optional().describe("Page number"),
    perPage: z.number().optional().describe("Items per page"),
    search: z.string().optional().describe("Search query"),
  },
  async (params) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.perPage) qs.set("perPage", String(params.perPage));
    if (params.search) qs.set("search", params.search);
    const q = qs.toString();
    const data = await apiCall(API_BASE, `/dnszone${q ? `?${q}` : ""}`);
    return json(data);
  }
);

server.tool(
  "dns_get_zone",
  "Get DNS zone details",
  { dnsZoneId: z.string().describe("DNS zone ID") },
  async (params) => {
    const data = await apiCall(API_BASE, `/dnszone/${params.dnsZoneId}`);
    return json(data);
  }
);

server.tool(
  "dns_create_zone",
  "Create a new DNS zone",
  { domain: z.string().describe("Domain name (e.g. example.com)") },
  async (params) => {
    const data = await apiCall(API_BASE, "/dnszone", { method: "POST", body: { Domain: params.domain } });
    return json(data);
  }
);

server.tool(
  "dns_update_zone",
  "Update DNS zone settings",
  {
    dnsZoneId: z.string().describe("DNS zone ID"),
    customNameserversEnabled: z.boolean().optional().describe("Enable custom nameservers"),
    nameserver1: z.string().optional().describe("Custom nameserver 1"),
    nameserver2: z.string().optional().describe("Custom nameserver 2"),
    soaEmail: z.string().optional().describe("SOA email"),
    loggingEnabled: z.boolean().optional().describe("Enable query logging"),
  },
  async (params) => {
    const { dnsZoneId, ...body } = params;
    const data = await apiCall(API_BASE, `/dnszone/${dnsZoneId}`, { method: "POST", body });
    return json(data);
  }
);

server.tool(
  "dns_delete_zone",
  "Delete a DNS zone",
  { dnsZoneId: z.string().describe("DNS zone ID") },
  async (params) => {
    const data = await apiCall(API_BASE, `/dnszone/${params.dnsZoneId}`, { method: "DELETE" });
    return json(data);
  }
);

server.tool(
  "dns_add_record",
  "Add a DNS record to a zone",
  {
    dnsZoneId: z.string().describe("DNS zone ID"),
    type: z.number().describe("Record type (0=A, 1=AAAA, 2=CNAME, 3=TXT, 4=MX, 5=Redirect, 6=Flatten, 7=PullZone, 8=SRV, 9=CAA, 10=PTR, 11=Script, 12=NS)"),
    name: z.string().describe("Record name (subdomain or @ for root)"),
    value: z.string().describe("Record value"),
    ttl: z.number().optional().describe("TTL in seconds (default 300)"),
    priority: z.number().optional().describe("Priority (for MX/SRV)"),
    weight: z.number().optional().describe("Weight (for SRV)"),
    port: z.number().optional().describe("Port (for SRV)"),
  },
  async (params) => {
    const { dnsZoneId, ...body } = params;
    const data = await apiCall(API_BASE, `/dnszone/${dnsZoneId}/records`, {
      method: "PUT",
      body: { ...body, Ttl: body.ttl ?? 300 },
    });
    return json(data);
  }
);

server.tool(
  "dns_update_record",
  "Update an existing DNS record",
  {
    dnsZoneId: z.string().describe("DNS zone ID"),
    recordId: z.string().describe("DNS record ID"),
    type: z.number().optional().describe("Record type"),
    name: z.string().optional().describe("Record name"),
    value: z.string().optional().describe("Record value"),
    ttl: z.number().optional().describe("TTL in seconds"),
    priority: z.number().optional().describe("Priority"),
    weight: z.number().optional().describe("Weight"),
  },
  async (params) => {
    const { dnsZoneId, recordId, ...body } = params;
    const data = await apiCall(API_BASE, `/dnszone/${dnsZoneId}/records/${recordId}`, {
      method: "POST",
      body,
    });
    return json(data);
  }
);

server.tool(
  "dns_delete_record",
  "Delete a DNS record",
  {
    dnsZoneId: z.string().describe("DNS zone ID"),
    recordId: z.string().describe("DNS record ID"),
  },
  async (params) => {
    const data = await apiCall(API_BASE, `/dnszone/${params.dnsZoneId}/records/${params.recordId}`, {
      method: "DELETE",
    });
    return json(data);
  }
);

server.tool(
  "dns_enable_dnssec",
  "Enable DNSSEC on a DNS zone",
  { dnsZoneId: z.string().describe("DNS zone ID") },
  async (params) => {
    const data = await apiCall(API_BASE, `/dnszone/${params.dnsZoneId}/dnssec/enable`, { method: "POST" });
    return json(data);
  }
);

server.tool(
  "dns_disable_dnssec",
  "Disable DNSSEC on a DNS zone",
  { dnsZoneId: z.string().describe("DNS zone ID") },
  async (params) => {
    const data = await apiCall(API_BASE, `/dnszone/${params.dnsZoneId}/dnssec/disable`, { method: "POST" });
    return json(data);
  }
);

// ── Start ───────────────────────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
