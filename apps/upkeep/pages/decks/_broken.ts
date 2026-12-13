// A picture that does not arrive. The pictures are Scryfall's, from this app's copy of them, which has a picture once it has been fetched from Scryfall's image host (src/pictures.ts). That host can refuse every connection while Scryfall's API still names its pictures (it did on 12 December 2026), and a picture never fetched before cannot be had then. A page then shows what it shows for a card that has no picture, and no broken frame where the picture was to be.
import { useCallback, useState } from "react";

/** Whether the picture or pictures of `of` failed to arrive, and the `ref` and `onError` an `<img>` of them takes to say so. A picture that the page's own HTML asks for can fail before React is running, and React's `onError` never hears of an error that came before it: `ref` looks at the picture when React reaches it. `of` names what the pictures are of, so that something else shown in the same place is tried afresh. */
export const useBroken = (
  of: string | undefined
): {
  broken: boolean;
  ref: (img: HTMLImageElement | null) => void;
  onError: () => void;
} => {
  const [failed, setFailed] = useState<string>();
  const onError = useCallback(() => {
    setFailed(of);
  }, [of]);
  const ref = useCallback(
    (img: HTMLImageElement | null) => {
      // A picture that is complete with no width is one that failed. One not asked for yet, as a lazy one out of sight, is not complete.
      if (img?.complete && img.naturalWidth === 0) {
        setFailed(of);
      }
    },
    [of]
  );
  return { broken: of !== undefined && failed === of, ref, onError };
};
