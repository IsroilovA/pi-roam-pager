// A place's switches on its Settings face, and the form of a place that overrides the ones above: one per type.
import { Stack } from "@earendil-works/elanor-react";
import type { ThingId } from "@earendil-works/pi-roam/v1";
import {
	CheckRow,
	ErrorLine,
	type MakeProps,
	RowList,
	RowNote,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMakeState,
	useMessages,
	useOverriddenStart,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Changed, isOn, SettingsKind, switched, type Type } from "../core/place-settings.ts";
import { messages } from "../messages.ts";
import { TypeList } from "../own.ts";

export const PLACE_READ = ["changed"] as const;
const TYPES = ["types"] as const;

export function PlaceSettings({ held, readOnly }: ThingSettingsProps<typeof SettingsKind, typeof PLACE_READ>) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = readOnly ? undefined : held.can.edit;
	return (
		<Stack align="stretch" gap="xxSmall">
			<RowNote>{t("placeNote")}</RowNote>
			<Switches
				changed={held.data.changed}
				onSwitch={
					edit === undefined
						? undefined
						: ({ name }, on) => void action.overlap((ctx) => edit.switchType({ type: name, on }, ctx))
				}
				row={SwitchRow}
			/>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

type Props = MakeProps<{ readonly changed: Changed }>;
const NONE: Changed = {};

/** Override here starts from the switches in effect, so a place changes only what it wants to. */
export function PlaceSettingsMake({ overrides, ...props }: Props) {
	return overrides === undefined ? <Form {...props} start={NONE} /> : <FormFrom {...props} thing={overrides} />;
}

function FormFrom({ thing, ...props }: Props & { readonly thing: ThingId }) {
	const { start } = useOverriddenStart(
		SettingsKind,
		props.workspace,
		thing,
		PLACE_READ,
		(data): Changed => data.changed,
		NONE,
	);
	return start === undefined ? null : <Form {...props} start={start} />;
}

function Form({ blocked, onState, prefill, start }: Props & { readonly start: Changed }) {
	const { t } = useMessages(messages);
	const [changed, setChanged] = useState(prefill?.changed ?? start);
	useMakeState(onState, () => ({ kind: "ready", input: { changed } }), [changed]);
	return (
		<div>
			<RowNote>{t("placeNote")}</RowNote>
			<Switches
				changed={changed}
				onSwitch={blocked ? undefined : (type, on) => setChanged(switched(changed, type, on))}
				row={CheckRow}
			/>
		</div>
	);
}

function Switches({
	changed,
	onSwitch,
	row: Row,
}: {
	readonly changed: Changed;
	readonly onSwitch: ((type: Type, on: boolean) => void) | undefined;
	readonly row: typeof CheckRow;
}) {
	const hold = useHeld(TypeList, {}, TYPES);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	return (
		<RowList>
			{hold.held.data.types.map((type) => (
				<Row
					checked={isOn(type, changed)}
					data={{ "data-pager-type": type.name }}
					description={type.description}
					key={type.name}
					label={type.title}
					onChange={onSwitch === undefined ? undefined : (on) => onSwitch(type, on)}
				/>
			))}
		</RowList>
	);
}
