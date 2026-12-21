import dynamic from "next/dynamic";
import Head from "next/head";
import ShareTags from "../components/ShareTags";

const BoatDeck = dynamic(() => import("../components/titanic/BoatDeck"), { ssr: false });

const TITLE = "The Boat Deck | Vanta";
const DESCRIPTION =
  "Carry a letter across the Titanic's boat deck on the night of 14 April 1912, or walk it freely, lit by its own lamps and the stars, in vanta's own WebGPU engine.";

// A Name in October, drawn by Obscura: the crossing, the logbook, the ship
// survey and the free walk. The studio computer opens it in a frame, which it
// knows by the vanta-recording tag (lib/studio/recording.js).
export default function BoatDeckPage() {
  return (
    <>
      <Head>
        <title>{TITLE}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="vanta-recording" content="A Name in October" />
      </Head>
      <ShareTags path="/boat-deck" title={TITLE} description={DESCRIPTION} />
      <BoatDeck />
      <noscript>
        <p>
          The boat deck is drawn in the browser and needs JavaScript. Return to the <a href="/studio">studio</a>.
        </p>
      </noscript>
    </>
  );
}
