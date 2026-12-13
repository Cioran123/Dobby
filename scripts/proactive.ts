// Proactive demo: text the office manager about next week's event and offer to book cleaning + catering.
//   npm run proactive        (then reply "yes" from the phone; `npm run photon` must be running)
import { sendEventPrepOffer } from "@/lib/proactive";

await sendEventPrepOffer();
console.log("Offer sent. Reply yes or no from the phone.");
