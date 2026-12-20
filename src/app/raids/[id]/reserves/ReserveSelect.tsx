"use client";

import { useState, useTransition } from "react";
import { ItemPicker } from "@/components/ItemPicker";
import { saveReserve } from "./actions";

export function ReserveSelect({
  raidID,
  signupID,
  currentItemID,
  items,
  disabled,
}: {
  raidID: number;
  signupID: number;
  currentItemID: number;
  items: { id: number; name: string }[];
  disabled?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [value, setValue] = useState(currentItemID);

  return (
    <ItemPicker
      items={items}
      value={value}
      disabled={disabled || isPending}
      onChange={(itemID) => {
        setValue(itemID);
        startTransition(async () => {
          await saveReserve(raidID, signupID, itemID);
        });
      }}
    />
  );
}
