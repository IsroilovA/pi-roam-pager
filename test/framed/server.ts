// Pi's page says who may show it in a frame, by the relay a request came through. This is one, whose word is a header.
import { defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";

const framedPlugin = plugin("example.framed");

export default defineFacet((_host, self) => {
	self.contribute(Http, {
		relays: [
			{
				name: framedPlugin.name,
				verify: ({ headers }) => ({
					origin: `http://${headers.get("host")}`,
					framer: headers.get("x-test-framer") ?? "",
				}),
			},
		],
	});
});
