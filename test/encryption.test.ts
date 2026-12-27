// The encryption gives the example of RFC 8291, section 5.
import assert from "node:assert/strict";
import { createECDH } from "node:crypto";
import { it } from "node:test";
import { encrypt } from "../core/push/encryption.ts";

const EXPECTED =
	"DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6Tlz" +
	"AC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN";

it("encrypts the RFC's example", () => {
	const keys = createECDH("prime256v1");
	keys.setPrivateKey("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url");
	const body = encrypt(
		"When I grow up, I want to be a watermelon",
		{
			p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
			auth: "BTBZMqHH6r4Tts7J_aSIgg",
		},
		{ keys, salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url") },
	);
	assert.equal(body.toString("base64url"), EXPECTED);
});
