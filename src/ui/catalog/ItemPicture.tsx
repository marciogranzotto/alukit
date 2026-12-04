import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Figure } from "../../mesh/figure.ts";
import type { ItemCard } from "../../server/catalog.ts";
import type { Photo } from "../../server/photos.ts";
import { drawingOf } from "./drawings.ts";
import { type Loading, photos } from "./photos.ts";
import { altText, caption, cardPicture, type Picture, type Pictured } from "./picture.ts";
import { SectionThumb, sizeOf } from "./SectionThumb.tsx";

/**
 * An item's picture in the catalog's list and on its card (design §8; docs/ux/contracts.md;
 * notes/catalog-pictures.md, "cp"). `picture.ts` says which picture and what its label says; this
 * draws it, in a box of its full size from the start. Owner: S2.
 */

/** Whether a photo failed to load, and what to call when it does. A new version starts afresh. */
export function usePhotoFailed(photo: Photo | undefined): [boolean, () => void] {
  const [failed, setFailed] = useState<string>();
  return [photo !== undefined && failed === photo.v, () => setFailed(photo?.v)];
}

/**
 * How far outside the list's window a row's photo is fetched: far enough that it is there before
 * the browser draws the row. Chromium draws a scrolling list's rows well ahead of the window, and
 * a photo that arrives after its row was drawn makes it draw that part of the list again, which
 * made the scroll miss frames with a 120 px margin (notes/catalog-pictures.md, "Scrolling: the
 * cause"). 1,250 px is the margin Chromium itself uses for `loading="lazy"` images on a fast
 * connection, and a local server is one.
 */
const AHEAD = "1250px 0px";

/** A photo, fetched once its box is near what is in view, and dropped if it leaves before that. */
function PhotoImage({
  id,
  photo,
  alt,
  onFail,
}: {
  id: string;
  photo: Photo;
  alt: string;
  onFail: () => void;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState(() => photos.ready(photo.v));
  const { v } = photo;
  useEffect(() => {
    const here = photos.ready(v);
    setUrl(here);
    const el = box.current;
    if (here !== undefined || !el) return;
    let live = true;
    let loading: Loading | undefined;
    const near = new IntersectionObserver(
      (entries) => {
        const inView = entries[entries.length - 1]?.isIntersecting === true;
        if (!inView) {
          loading?.drop();
          loading = undefined;
        } else if (!loading) {
          loading = photos.load(id, v);
          loading.url.then(
            (u) => live && setUrl(u),
            () => live && onFail(),
          );
        }
      },
      { root: el.closest(".cat-results"), rootMargin: AHEAD },
    );
    near.observe(el);
    return () => {
      live = false;
      near.disconnect();
      loading?.drop();
    };
  }, [id, v]);
  return (
    <span ref={box} class="pic-load">
      {url !== undefined && <img src={url} alt={alt} decoding="async" onError={onFail} />}
    </span>
  );
}

/** A drawing, coloured by the theme (shell.css, `.fig`). */
function FigureDrawing({ figure }: { figure: Figure }) {
  return (
    <svg class="fig" viewBox="0 0 100 100" aria-hidden="true">
      {drawingOf(figure).paths.map((p, i) => (
        // A figure's paths are always the same, in the same order, and have no other identity.
        <path
          key={i}
          class={`${typeof p.tone === "number" ? `t${p.tone}` : p.tone}${p.seam ? " seam" : ""}`}
          d={p.d}
        />
      ))}
    </svg>
  );
}

const PACKAGE = <path d="M24 5l17 9v20l-17 9-17-9V14zM7 14l17 9 17-9M24 23v20" />;

/** A symbol of each kind, for an item with no picture. None is a drawing of the item. */
const KINDS: Readonly<Record<string, JSX.Element>> = {
  bar: <path d="M6 24h14v14H6zM6 24L26 8h14L20 24M40 8v14L20 38" />,
  // Two members and the joint between them, and no connector's own shape.
  connector: (
    <>
      <path d="M6 18h14v24H6zM20 28h22v14H20z" />
      <circle cx="20" cy="28" r="7" />
    </>
  ),
  fastener: <path d="M13 6h22v9H13zM19 15h10v27H19zM19 22h10M19 28h10M19 34h10" />,
  // A hinge: two leaves, their holes, and the knuckle between them.
  accessory: (
    <>
      <path d="M5 10h15v28H5zM28 10h15v28H28zM20 7h8v34h-8zM20 18h8M20 30h8" />
      <circle cx="12" cy="17" r="2" />
      <circle cx="12" cy="31" r="2" />
      <circle cx="36" cy="17" r="2" />
      <circle cx="36" cy="31" r="2" />
    </>
  ),
  carriage: <path d="M12 10h24v16H12zM4 26h40v10H4zM18 10v16M30 10v16" />,
  panel: <path d="M8 13l26-6v28L8 41zM34 7l5 3v28l-5-3M8 41l5 3 26-6" />,
  plate: (
    <>
      <path d="M6 12h36v24H6z" />
      <circle cx="14" cy="24" r="3" />
      <circle cx="34" cy="24" r="3" />
    </>
  ),
  "bent-angle": <path d="M8 6h8v26h26v8H8z" />,
};

function KindSymbol({ kind }: { kind: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      {KINDS[kind] ?? PACKAGE}
    </svg>
  );
}

function Body({
  id,
  item,
  picture,
  alt,
  onFail,
}: {
  id: string;
  item: Pictured;
  picture: Picture;
  alt: string;
  onFail: () => void;
}) {
  switch (picture.how) {
    case "photo":
      return (
        <PhotoImage key={picture.photo.v} id={id} photo={picture.photo} alt={alt} onFail={onFail} />
      );
    case "section":
      return item.section ? <SectionThumb s={item.section} size={56} /> : null;
    case "drawing":
      return <FigureDrawing figure={picture.figure} />;
    case "none":
      return <KindSymbol kind={item.kind} />;
  }
}

/** A list row's picture: decorative, since the row names the item and says what it is shown by. */
export function ItemThumb({
  id,
  item,
  picture,
  onFail,
}: {
  id: string;
  item: Pictured;
  picture: Picture;
  onFail: () => void;
}) {
  return (
    <span class={`pic ${picture.how}`} data-how={picture.how} aria-hidden="true">
      <Body id={id} item={item} picture={picture} alt="" onFail={onFail} />
    </span>
  );
}

/** A card's picture, large, with what it is; and a bar's section, to its own proportions. */
export function CardPictures({ card }: { card: ItemCard }) {
  const { entry, section } = card;
  const [failed, onFail] = usePhotoFailed(card.photo);
  const item: Pictured = {
    kind: entry.kind,
    name: entry.name,
    ...(card.photo ? { photo: card.photo } : {}),
    ...(card.figure ? { figure: card.figure } : {}),
    ...(section ? { section, fidelity: section.fidelity } : {}),
  };
  const picture = cardPicture(item, failed);
  const alt = altText(item, picture);
  const size = section ? sizeOf({ thumb: section }) : undefined;
  return (
    <div class="card-pictures">
      <figure class="card-picture" data-testid="card-picture" data-how={picture.how}>
        <span
          class={`pic large ${picture.how}`}
          // An <img> has its own text; a drawing's is the box's.
          {...(picture.how === "photo" ? {} : { role: "img", "aria-label": alt })}
        >
          <Body id={entry.id} item={item} picture={picture} alt={alt} onFail={onFail} />
        </span>
        <figcaption class="sub">{caption(item, picture)}</figcaption>
      </figure>
      {section && (
        <figure class="card-picture section" data-testid="card-section">
          <SectionThumb s={section} size={96} />
          <figcaption class="sub">Section{size ? `, ${size[0]} × ${size[1]} mm` : ""}</figcaption>
        </figure>
      )}
    </div>
  );
}
