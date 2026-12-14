// Cloudflare çalışma zamanı modülü için asgari tip bildirimi (workers-types kurulu değil).
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
}
