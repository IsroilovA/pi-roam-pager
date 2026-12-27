// Notifications in a person's own settings: this device on or off, a test, whether they show text, the way to the
// switches of each type, and the person's other devices.
import { IconButton, Notice, Stack } from "@earendil-works/elanor-react";
import { idOf, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	ConfirmPopover,
	DeleteIcon,
	ErrorLine,
	type Held,
	NotAvailable,
	RowHeading,
	RowList,
	SwitchRow,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useThings,
	useWorkspace,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { pageSignIn } from "@earendil-works/pi-roam/v1/web/sign-in";
import { useEffect, useReducer, useState } from "react";
import { SettingsKind } from "../core/place-settings.ts";
import { ShowText } from "../core/show-text.ts";
import { messages } from "../messages.ts";
import { type MyDevice, MyDevices } from "../own.ts";
import { askPermission, isAllowed, obstacle, subscribe, unsubscribe } from "./this-device.ts";

/** The room Pi's own sections leave under their title. */
const SECTION = { paddingBlockStart: "var(--semantic-dimension-space-padding-medium)" };
const INFO = ["info"] as const;
const READ = ["key", "devices"] as const;
type Mine = Held<typeof MyDevices, typeof READ>;

export function MyNotifications() {
	const hold = useHeld(MyDevices, {}, READ);
	const types = useTypesHref();
	const [here] = useState(pageSignIn);
	const { t } = useMessages(messages);
	useLookAgain();
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "loading" || types.kind === "loading") return null;
	const { devices } = hold.held.data;
	const why = obstacle();
	return (
		<Stack align="stretch" data-pager-mine="" gap="medium" style={SECTION}>
			{why === undefined ? null : (
				<Notice.Root data-pager-why={why} live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t(why)}</Notice.Title>
				</Notice.Root>
			)}
			{/* Lists beside each other read as one. */}
			<div>
				{why === undefined ? (
					<ThisDevice mine={hold.held} own={devices.find(({ signIn }) => signIn === here)} />
				) : null}
				<WhatShows types={types.href} />
			</div>
			<OtherDevices mine={hold.held} others={devices.filter(({ signIn }) => signIn !== here)} />
		</Stack>
	);
}

/** The whole Pi's switches in its Settings, no `href` for someone who may not see them. */
function useTypesHref(): { readonly kind: "loading" } | { readonly kind: "known"; readonly href: string | undefined } {
	const links = useLinks();
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const listed = useThings(PI_WORKSPACE, { kind: SettingsKind });
	if (pi.kind === "loading" || listed.kind === "loading") return { kind: "loading" };
	const [row] = listed.kind === "ready" ? listed.rows : [];
	const thing = row === undefined ? undefined : idOf(SettingsKind, row);
	if (pi.kind !== "ready" || thing === undefined) return { kind: "known", href: undefined };
	const { workspace } = pi.held.data.info;
	return { kind: "known", href: links.href({ kind: "thing", workspace, thing }, { kind: "settings" }) };
}

function ThisDevice({ mine, own }: { readonly mine: Mine; readonly own: MyDevice | undefined }) {
	const { t } = useMessages(messages);
	const action = useAction(mine);
	const { key } = mine.data;
	const { register, remove, test } = mine.plain;
	const device = isAllowed() ? own : undefined;
	const change = (on: boolean) =>
		void action.run(async (ctx) => {
			if (on) {
				await askPermission();
				await register(await subscribe(key), ctx);
			} else {
				if (device !== undefined) await remove({ signIn: device.signIn }, ctx);
				await unsubscribe();
			}
		});
	return (
		<>
			<RowList>
				<SwitchRow
					checked={device !== undefined}
					data={{ "data-pager-here": "" }}
					disabled={action.pending || key === ""}
					label={t("thisDevice")}
					onChange={change}
				/>
				{/* Always there, so that nothing moves when the switch changes. */}
				<ActionRow
					data={{ "data-pager-test": "" }}
					disabled={device === undefined || action.pending}
					label={t("test")}
					onChoose={() => {
						if (device !== undefined) void action.run((ctx) => test({ signIn: device.signIn }, ctx));
					}}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}

/** Permission may have changed in the browser's or the device's own settings. */
function useLookAgain(): void {
	const [, look] = useReducer((times: number) => times + 1, 0);
	useEffect(() => {
		window.addEventListener("focus", look);
		return () => window.removeEventListener("focus", look);
	}, []);
}

/** What a person's notifications show, and the way to which there are. */
function WhatShows({ types }: { readonly types: string | undefined }) {
	const { t } = useMessages(messages);
	const [isShown, setShown] = usePreference(ShowText);
	const action = useAction();
	return (
		<>
			<RowList>
				<SwitchRow
					checked={isShown}
					data={{ "data-pager-show-text": "" }}
					description={t("showTextWhere")}
					label={t("showText")}
					onChange={(on) => void action.overlap((ctx) => setShown(on, ctx))}
				/>
				{types === undefined ? null : (
					<ValueRow data={{ "data-pager-types": "" }} href={types} label={t("types")} />
				)}
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}

function OtherDevices({ mine, others }: { readonly mine: Mine; readonly others: readonly MyDevice[] }) {
	const { t } = useMessages(messages);
	if (others.length === 0) return null;
	return (
		<Stack align="stretch" gap="xxSmall">
			<RowHeading>{t("otherDevices")}</RowHeading>
			<RowList data={{ "data-pager-others": "" }}>
				{others.map(({ signIn, label, lastUsedAt }) => {
					const name = label === "" ? t("aBrowser") : label;
					return (
						<ValueRow
							control={
								<ConfirmPopover
									act={t("remove")}
									onConfirm={async (ctx) => void (await mine.plain.remove({ signIn }, ctx))}
									text={t("removeWhat")}
									title={t("removeAsk", name)}
									trigger={
										<IconButton aria-label={t("removeName", name)}>
											<DeleteIcon />
										</IconButton>
									}
								/>
							}
							description={t("lastUsed", lastUsedAt)}
							key={signIn}
							label={name}
						/>
					);
				})}
			</RowList>
		</Stack>
	);
}
