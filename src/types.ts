export type Subscription = {
  url: string;
  kind: string;
  name: string;
  group: string;
  icon?: string;
  mode?: string;
  route?: string;
  identityUrl?: string;
};
export type Feed = Subscription & {
  id: string;
  error: string;
  updated: number;
  attempt: number;
  failures?: number;
  archived?: number;
};
export type Block = {
  text?: string;
  image?: string;
  video?: string;
  code?: boolean;
  quote?: boolean;
  heading?: boolean;
  anchors?: { label: string; url: string }[];
};
export type Item = {
  id: string;
  title: string;
  excerpt: string;
  date: number;
  body: Block[];
  author?: string;
  href?: string;
  image?: string;
  video?: boolean;
  duration?: string;
  minutes?: number;
  social?: boolean;
  folded?: boolean;
  summaryOnly?: boolean;
  exactHref?: boolean;
  parsedId?: string;
  fragmentSource?: string;
  legacy?: { id: string; title: string; bodyHash: string };
  bodyHash?: string;
};
export type Article = Omit<Item, "body"> & {
  feed: string;
  seen: number;
  star: number;
  discovered: number;
  ordinal?: number;
  related?: Article[];
};
export type Validators = { url: string; etag?: string; modified?: string };
export type ParsedFeed = {
  validators?: Validators;
  unchanged?: boolean;
  title: string;
  items: Item[];
  icon?: string;
  site?: string;
};
export type Model = { provider: string; model: string };
export type Preferences = {
  target: string;
  auto: boolean;
  askTranslation?: boolean;
  list: boolean;
  body: boolean;
  background: boolean;
  backgroundX: boolean;
  cache: boolean;
  skip: boolean;
  rules: string;
  dedupe: boolean;
  model: Model | null;
  hub: string;
  above?: boolean;
};
export type Library = {
  feeds: Feed[];
  posts: Article[];
  prefs: Preferences;
  revision?: string;
  ruleScope?: string;
};
export type TranslationLine =
  string | { error: string; retryGroup?: string; refused?: boolean };
export type TranslationRequest = {
  partial?: boolean;
  id: string;
  full?: boolean;
  part?: number;
  selection?: string;
  offsets?: number[];
  bodyHash?: string;
};
export type RefreshRequest = {
  ids?: string[];
  auto?: boolean;
  report?: boolean;
};
export type RefreshReport = {
  updated: number;
  added: number;
  errors: string[];
};
export type AuthorGroup = { name: string; ids: string[] };
export type ReaderApi = Pick<
  import("./host.ts").default,
  (typeof import("./common.ts").methods)[number]
> & {
  image?(request: { url: string }): Promise<string>;
  ask(prompt: string): void;
  openPlugin(): boolean;
};
export type TranslateJob = {
  cached: () => string[] | undefined;
  id: string;
  live: () => boolean;
  complete: (lines: string[], error?: string) => void;
};
export type ReaderActions = {
  api: ReaderApi;
  p: Article;
  ask: (
    p: Article,
    selection?: string,
    intent?: "summary" | "verify" | "explain",
  ) => void;
  copy: (text: string) => void;
};
