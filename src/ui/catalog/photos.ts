import { getImage } from "../api.ts";

/**
 * The catalog's photos, from the local server (design §7.2, §8; notes/catalog-pictures.md, "cp").
 * An `<img>` cannot send the token, so a photo is fetched as every `/api` request is, with the
 * token in its header, and shown from a `blob:` URL, which the page's policy allows. The token is
 * in no address, so it reaches no history, log or cache key.
 *
 * A photo is asked for once, by its version, however many items have it, and only while something
 * in view wants it. A few are fetched at once: a browser gives a host six connections, and the
 * event stream keeps one. A photo fetched stays for the life of the page: one blob per photo, and
 * the whole Forseti catalog's are under 2 MB. One that failed is asked for again when it is next
 * shown.
 */

/** How many photos are fetched at once. */
const AT_ONCE = 4;

export interface Loading {
  url: Promise<string>;
  /** Says that this caller no longer wants it. */
  drop(): void;
}

interface Job {
  path: string;
  wanted: number;
  started: boolean;
  url: Promise<string>;
  done: (url: string) => void;
  failed: (why: unknown) => void;
}

export class PhotoLoader {
  readonly #get: (path: string) => Promise<Blob>;
  readonly #toUrl: (blob: Blob) => string;
  readonly #atOnce: number;
  readonly #ready = new Map<string, string>();
  /** The photos wanted and not here yet, by version, in the order asked for. */
  readonly #jobs = new Map<string, Job>();
  #busy = 0;

  constructor(
    get: (path: string) => Promise<Blob> = getImage,
    toUrl: (blob: Blob) => string = (b) => URL.createObjectURL(b),
    atOnce = AT_ONCE,
  ) {
    this.#get = get;
    this.#toUrl = toUrl;
    this.#atOnce = atOnce;
  }

  /** A photo already here. */
  ready(v: string): string | undefined {
    return this.#ready.get(v);
  }

  /** Asks for an item's photo. */
  load(id: string, v: string): Loading {
    const here = this.#ready.get(v);
    if (here !== undefined) return { url: Promise.resolve(here), drop: () => {} };
    let job = this.#jobs.get(v);
    if (!job) {
      let done: Job["done"] = () => {};
      let failed: Job["failed"] = () => {};
      const url = new Promise<string>((ok, no) => {
        done = ok;
        failed = no;
      });
      // Each caller handles a failure itself; when all have gone, nobody needs to.
      url.catch(() => {});
      const path = `/api/catalog/picture?id=${encodeURIComponent(id)}&v=${encodeURIComponent(v)}`;
      job = { path, wanted: 0, started: false, url, done, failed };
      this.#jobs.set(v, job);
    }
    const mine = job;
    mine.wanted++;
    this.#next();
    let dropped = false;
    return {
      url: mine.url,
      drop: () => {
        if (dropped) return;
        dropped = true;
        mine.wanted--;
        if (mine.wanted === 0 && !mine.started) this.#jobs.delete(v);
      },
    };
  }

  #next(): void {
    for (const [v, job] of this.#jobs) {
      if (this.#busy >= this.#atOnce) return;
      if (job.started) continue;
      job.started = true;
      this.#busy++;
      void this.#fetch(v, job);
    }
  }

  async #fetch(v: string, job: Job): Promise<void> {
    try {
      const url = this.#toUrl(await this.#get(job.path));
      this.#ready.set(v, url);
      job.done(url);
    } catch (e) {
      job.failed(e);
    } finally {
      this.#jobs.delete(v);
      this.#busy--;
      this.#next();
    }
  }
}

/** The app's one loader. */
export const photos = new PhotoLoader();
