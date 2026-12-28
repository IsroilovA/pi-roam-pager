// Notifications in a person's own settings: this device on or off, a test, whether they show text, the types they want,
// and their other devices.
import { IconButton, Notice, Stack } from "@earendil-works/elanor-react";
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
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { ShowText } from "../core/show-text.ts";
import { isOn, switched, TypeSwitches } from "../core/type-switches.ts";
import { messages } from "../messages.ts";
import { type MyDevice, MyDevices, TypeList } from "../own.ts";
import type { ThisDevice } from "./device.ts";
import { useOwnRow, useThisDevice } from "./this-device.ts";

/** The room Pi's own sections leave under their title. */
const SECTION = { paddingBlockStart: "var(--semantic-dimension-space-padding-medium)" };
const TYPES = ["types"] as const;
const READ = ["key", "devices"] as const;
type Mine = Held<typeof MyDevices, typeof READ>;

export function MyNotifications() {
	const hold = useHeld(MyDevices, {}, READ);
	const { t } = useMessages(messages);
	const device = useThisDevice();
	const own = useOwnRow(hold.kind === "ready" ? hold.held.data.devices : undefined);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "loading" || device === undefined) return null;
	const { devices } = hold.held.data;
	const { standing } = device;
	const why = standing === "allowed" || standing === "notAsked" ? undefined : standing;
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
				{why === undefined ? <DeviceRows device={device} mine={hold.held} own={own} /> : null}
				<Previews />
			</div>
			<Types />
			<OtherDevices mine={hold.held} others={devices.filter((row) => row !== own)} />
		</Stack>
	);
}

type DeviceProps = { readonly device: ThisDevice; readonly mine: Mine; readonly own: MyDevice | undefined };

function DeviceRows({ device, mine, own }: DeviceProps) {
	const { t } = useMessages(messages);
	const action = useAction(mine);
	const { key } = mine.data;
	const { register, remove, test } = mine.plain;
	const row = device.standing === "allowed" ? own : undefined;
	const change = (on: boolean) =>
		void action.run(async (ctx) => {
			if (on) await register({ address: await device.turnOn(key), host: device.host }, ctx);
			else {
				if (row !== undefined) await remove({ signIn: row.signIn }, ctx);
				await device.turnOff();
			}
		});
	return (
		<>
			<RowList>
				<SwitchRow
					checked={row !== undefined}
					data={{ "data-pager-here": "" }}
					disabled={action.pending || key === ""}
					label={t("thisDevice")}
					onChange={change}
				/>
				{/* Always there, so that nothing moves when the switch changes. */}
				<ActionRow
					data={{ "data-pager-test": "" }}
					disabled={row === undefined || action.pending}
					label={t("test")}
					onChoose={() => {
						if (row !== undefined) void action.run((ctx) => test({ signIn: row.signIn }, ctx));
					}}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}

function Previews() {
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
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}

function Types() {
	const { t } = useMessages(messages);
	const hold = useHeld(TypeList, {}, TYPES);
	const [changed, setChanged] = usePreference(TypeSwitches);
	const action = useAction();
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	return (
		<Stack align="stretch" gap="xxSmall">
			<RowHeading>{t("types")}</RowHeading>
			<RowList>
				{hold.held.data.types.map((type) => (
					<SwitchRow
						checked={isOn(type, changed)}
						data={{ "data-pager-type": type.name }}
						description={type.description}
						disabled={action.pending}
						key={type.name}
						label={type.title}
						// One after another: each writes all of them.
						onChange={(on) => void action.run((ctx) => setChanged(switched(changed, type, on), ctx))}
					/>
				))}
			</RowList>
			<ErrorLine text={action.error} />
		</Stack>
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
