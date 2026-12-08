import { useEffect, useRef } from "react";
import { validateAvatar } from "open-bot-avatar";
import { mountAvatar, type MountedAvatar } from "open-bot-avatar/dom";
import kalli from "./kalli.json";

export type AvatarState = "idle" | "thinking" | "working" | "waiting" | "blocked" | "done";
type Look = { x: number; y: number } | null;

const checked = validateAvatar(kalli);
if (!checked.ok) throw new Error(checked.errors.join("\n"));
const definition = checked.value;

export default function BotAvatar(props: {
  state: AvatarState;
  color: string;
  size: number;
  mood?: "happy";
  /** Augen folgen Maus/Finger auf der ganzen Seite. */
  follow?: boolean;
  /** Feste Blickrichtung, gewinnt über follow. */
  lookAt?: Look;
  /** Einmal gezeichnet, ohne Animation (kleine Avatare neben Blasen). */
  still?: boolean;
  depth?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const avatar = useRef<MountedAvatar | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    avatar.current = mountAvatar(el, {
      definition,
      color: props.color,
      state: props.state,
      mood: props.mood ?? "neutral",
      depth: props.depth,
      followPointer: !!props.follow,
      lookAt: props.lookAt ?? null,
      still: !!props.still,
      reducedMotion: "system",
      label: "",
    });
    return () => {
      avatar.current?.destroy();
      avatar.current = null;
    };
  }, [props.still]);
  useEffect(() => {
    avatar.current?.update({ state: props.state, color: props.color, mood: props.mood ?? "neutral" });
  }, [props.state, props.color, props.mood]);
  const lx = props.lookAt?.x;
  const ly = props.lookAt?.y;
  useEffect(() => {
    avatar.current?.update({ lookAt: lx == null || ly == null ? null : { x: lx, y: ly }, followPointer: !!props.follow });
  }, [lx, ly, props.follow]);
  return <div ref={host} aria-hidden="true" style={{ width: props.size, height: props.size }} />;
}
