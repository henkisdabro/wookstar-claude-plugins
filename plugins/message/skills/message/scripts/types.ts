export interface FragmentMeta {
  to: string;
  subject: string;
  cc?: string;
  bcc?: string;
  title?: string;
  channel?: string;
  tier?: string;
}

export interface BuildResult {
  outputPath: string;
  meta: FragmentMeta;
  gmailBody: string;
  outlookBody: string;
  teamsBody: string;
  rawBody: string;
  html: string;
  source: number;   // the fragment's mtime (ms) this build was made from
}
