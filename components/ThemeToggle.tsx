"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/Select";
import { Moon, Sun, Monitor } from "lucide-react";
import {
  THEME_OPTIONS,
  useThemePreference,
  type ThemeOption,
} from "@/lib/hooks/useThemePreference";

const ICONS: Record<ThemeOption, React.ReactNode> = {
  light: <Sun className="h-4 w-4" />,
  dark: <Moon className="h-4 w-4" />,
  system: <Monitor className="h-4 w-4" />,
};

export function ThemeToggle() {
  const { theme, setTheme } = useThemePreference();

  return (
    <Select value={theme} onValueChange={(value) => setTheme(value as ThemeOption)}>
      <SelectTrigger className="h-9 w-9 md:w-[140px] p-0 md:px-3 border border-border/60 dark:border-border/40 [&>svg]:hidden md:[&>svg]:inline-flex">
        <div className="flex items-center gap-0 md:gap-2 justify-center md:justify-start w-full">
          {ICONS[theme]}
          <span className="hidden md:inline">
            <SelectValue />
          </span>
        </div>
      </SelectTrigger>
      <SelectContent align="end" position="popper" className="w-fit max-w-fit">
        {THEME_OPTIONS.map(({ value, label }) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
