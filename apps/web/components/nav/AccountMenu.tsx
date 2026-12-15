"use client";

import { UserButton } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { settingsPath } from "../../lib/account-settings";
import { allowNavigation } from "../../lib/unsaved";
import { Icon } from "../ui/Icon";

export function AccountMenu() {
  const router = useRouter();
  function go(path: string) {
    if (allowNavigation()) router.push(path);
  }

  return (
    <UserButton
      userProfileMode="navigation"
      userProfileUrl={settingsPath}
      appearance={{
        elements: { userButtonPopoverActionButton__manageAccount: "hidden" },
      }}
    >
      <UserButton.MenuItems>
        <UserButton.Action
          label="Profile"
          labelIcon={<Icon name="user" />}
          onClick={() => go(`${settingsPath}/profile`)}
        />
        <UserButton.Action
          label="Account settings"
          labelIcon={<Icon name="sliders" />}
          onClick={() => go(settingsPath)}
        />
        <UserButton.Action
          label="My Support Tickets"
          labelIcon={<Icon name="inbox" />}
          onClick={() => go("/contact/tickets")}
        />
        <UserButton.Action label="signOut" />
      </UserButton.MenuItems>
    </UserButton>
  );
}
