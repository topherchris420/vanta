import dynamic from "next/dynamic";
import Head from "next/head";
import ShareTags from "../components/ShareTags";

const BoatDeck = dynamic(() => import("../components/titanic/BoatDeck"), { ssr: false });

const TITLE = "The Boat Deck | Vanta";
const DESCRIPTION =
  "Walk the Titanic's boat deck at 11:40 p.m. on 14 April 1912, lit by its own lamps and the stars, in vanta's own WebGPU engine.";

// A companion to the studio's recording, A Name in October: its ship and
// deck plan, walked freely in the first person and drawn by Obscura.
export default function BoatDeckPage() {
  return (
    <>
      <Head>
        <title>{TITLE}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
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
