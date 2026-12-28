// The bell beside Send: a person presses it while the agent works, and is told once when it is done. There only for
// someone with a device on.
import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useHeld, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { messages } from "../messages.ts";
import { Bell as BellObject, MyDevices } from "../own.ts";
import styles from "./bell.module.css";
import { BellIcon } from "./bell-icons.tsx";

const ACTIVITY = ["activity"] as const;
const DEVICES = ["devices"] as const;
const ON = ["on"] as const;

export function Bell({ where: { session, conversation } }: ComposerButtonProps) {
	const hold = useWorkspace(session, ACTIVITY);
	if (session === undefined || hold.kind !== "ready") return null;
	// Cast: a session's summary is this one.
	const summary = hold.held.data.activity.summary as SessionSummary | null;
	if (summary === null || summary.busy === 0 || summary.main !== conversation) return null;
	return <WithDevice session={session} />;
}

function WithDevice({ session }: { readonly session: SessionId }) {
	const mine = useHeld(MyDevices, {}, DEVICES);
	if (mine.kind !== "ready" || mine.held.data.devices.length === 0) return null;
	return <BellButton session={session} />;
}

function BellButton({ session }: { readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const hold = useHeld(BellObject, { session }, ON);
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const [isOver, setOver] = useState(false);
	if (hold.kind !== "ready") return null;
	const { on } = hold.held.data;
	const { press } = hold.held.plain;
	return (
		// A press that failed is said without hovering, which a phone can't.
		<Tooltip.Root onOpenChange={setOver} open={isOver || action.error !== undefined}>
			<Tooltip.Trigger
				render={
					<IconButton
						aria-label={t("bell")}
						aria-pressed={on}
						className={styles.bell}
						data-pager-bell={on ? "on" : "off"}
						density="default"
						hierarchy="tertiary"
						onClick={() => void action.overlap((ctx) => press({ on: !on }, ctx))}
					/>
				}
			>
				<BellIcon rings={on} />
			</Tooltip.Trigger>
			<Tooltip.Portal>
				<Tooltip.Positioner side="top">
					<Tooltip.Popup data-pager-bell-says="">{action.error ?? t(on ? "bellOn" : "bell")}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}
