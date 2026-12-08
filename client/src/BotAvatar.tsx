import { useEffect, useRef } from "react";
import { validateAvatar } from "open-bot-avatar";
import { mountAvatar, type MountedAvatar } from "open-bot-avatar/dom";
import kalli from "./kalli.json";

export type AvatarState = "idle" | "thinking" | "working" | "waiting" | "blocked" | "done";

const checked = validateAvatar(kalli);
if (!checked.ok) throw new Error(checked.errors.join("\n"));
const definition = checked.value;

export default function BotAvatar(props: { state: AvatarState; color: string; size: number; mood?: "happy" }) {
  const host = useRef<HTMLDivElement>(null);
  const avatar = useRef<MountedAvatar | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    avatar.current = mountAvatar(el, {
      definition,
      color: props.color,
      state: props.state,
      mood: props.mood,
      material: "flat",
      reducedMotion: "system",
      label: "",
    });
    return () => {
      avatar.current?.destroy();
      avatar.current = null;
    };
  }, []);
  useEffect(() => {
    avatar.current?.update({ state: props.state, color: props.color, mood: props.mood });
  }, [props.state, props.color, props.mood]);
  return <div ref={host} aria-hidden="true" style={{ width: props.size, height: props.size }} />;
}
