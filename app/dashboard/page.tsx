"use client";

import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { useUser } from "@clerk/nextjs";
import { useQuery, useMutation, useConvex, useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/Dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/Select";
import {
  AddMediaModal,
  ExistingListItem,
  existingItemKey,
} from "@/components/AddMediaModal";
import { MediaCard } from "@/components/media-card/MediaCard";
import { ShareListDialog } from "@/components/ShareListDialog";
import { EditListDialog } from "@/components/EditListDialog";
import { ThemeToggle } from "@/components/ThemeToggle";
import { WatchSubSection } from "@/components/section/WatchSection";
import { Doc, Id } from "@/convex/_generated/dataModel";
import {
  ArrowUpDown,
  Menu,
  X,
  Edit2,
  Trash,
  Download,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Film,
  Tv,
  Plus,
  MoreHorizontal,
  Users,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { useMutationWithError } from "@/lib/hooks/useMutationWithError";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogHeader,
  AlertDialogContent,
  AlertDialogTrigger,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogFooter,
} from "@/components/ui/AlertDialog";
import { MediaCardSkeleton } from "@/components/media-card/MediaCardSkeleton";
import { convertToCSV, downloadFile, generateFilename } from "@/lib/export";
import { todayLocalISO } from "@/lib/dates";
import {
  classifyDashboardItems,
  findDashboardTab,
  getDefaultDashboardTab,
  getHaventStartedCount,
  getLastActivityAt,
  type DashboardTab,
} from "@/lib/dashboard-sections";
import {
  UpdatesBanner,
  collectUnacknowledgedUpdates,
  formatLastUpdated,
} from "@/components/dashboard/UpdatesBanner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { cn } from "@/lib/utils";
import { useTvTrackingMode } from "@/lib/hooks/useTvTrackingMode";
import { useStableOrder } from "@/lib/hooks/useStableOrder";
import {
  THEME_OPTIONS,
  useThemePreference,
  type ThemeOption,
} from "@/lib/hooks/useThemePreference";
import type { TvTrackingMode } from "@/lib/episode-tracking";

type TypeFilter = "movie" | "tv";
type SortOption = "updated" | "added" | "release" | "rating" | "alpha" | "priority";

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "updated", label: "Recently updated" },
  { value: "added", label: "Date added" },
  { value: "release", label: "Release year" },
  { value: "rating", label: "Rating" },
  { value: "alpha", label: "A–Z" },
  { value: "priority", label: "Priority" },
];

const TV_MODE_OPTIONS: { value: TvTrackingMode; label: string; title: string }[] = [
  { value: "season", label: "Seasons", title: "Check off a whole season at a time" },
  { value: "episode", label: "Episodes", title: "Check off one episode at a time" },
];

const TYPE_FILTER_OPTIONS: {
  value: TypeFilter;
  label: string;
  icon: typeof Film;
}[] = [
  { value: "movie", label: "Movies", icon: Film },
  { value: "tv", label: "TV", icon: Tv },
];

type ListItemWithMedia = Doc<"listItems"> & {
  media: Doc<"media"> | null;
};

function DashboardCardGrid({
  items,
  canEdit,
  newSeasonIds,
  highlightedId,
}: {
  items: ListItemWithMedia[];
  canEdit: boolean;
  newSeasonIds?: Set<string>;
  highlightedId?: string | null;
}) {
  if (items.length === 0) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
      {items.map((item, index) => {
        const isNewSeason = newSeasonIds?.has(item._id);
        return (
          <div
            key={item._id}
            data-list-item-id={item._id}
            className={cn(
              "rounded-xl scroll-mt-4 transition-shadow duration-700",
              item._id === highlightedId &&
                "ring-2 ring-primary ring-offset-2 ring-offset-background",
              isNewSeason &&
                "rounded-xl ring-2 ring-[var(--primary-400)] dark:ring-[var(--primary-500)] ring-offset-2 ring-offset-background"
            )}
          >
            {isNewSeason && (
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--primary-700)] dark:text-[var(--primary-200)] bg-[var(--primary-50)] dark:bg-[var(--primary-800)] rounded-t-xl border-b border-[var(--primary-200)] dark:border-[var(--primary-600)]">
                New season out
              </div>
            )}
            <MediaCard
              canEdit={canEdit}
              listItem={item}
              priority={index < 6}
            />
          </div>
        );
      })}
    </div>
  );
}

export default function DashboardPage() {
  const { user, isLoaded } = useUser();

  // Get all lists (owned + member)
  const lists = useQuery(
    api.lists.getMyLists,
    isLoaded ? {} : "skip"
  );


  const convex = useConvex();
  const syncUser = useMutation(api.users.syncUser);
  const { mutate: createList, isPending: isCreatingList } =
    useMutationWithError(api.lists.createList, {
      successMessage: "List created",
    });
  const { mutate: updateList, isPending: isUpdatingList } =
    useMutationWithError(api.lists.updateList, {
      successMessage: "List updated",
    });
  const { mutate: deleteList, isPending: isDeletingList } =
    useMutationWithError(api.lists.deleteList, {
      successMessage: "List deleted",
    });
  const [selectedListId, setSelectedListId] = useState<Id<"lists"> | null>(
    null
  );
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isCreateListOpen, setIsCreateListOpen] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [newListDescription, setNewListDescription] = useState("");
  const [sortByPerList, setSortByPerList] = useState<Record<string, SortOption>>({});
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("movie");
  const { mode: tvMode, setMode: setTvMode } = useTvTrackingMode();
  const { theme, setTheme } = useThemePreference();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const [isEditListDialogOpen, setIsEditListDialogOpen] = useState(false);
  const [isShareListOpen, setIsShareListOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DashboardTab>("current");
  const [tabInitializedForList, setTabInitializedForList] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(() => Date.now());
  const [isRefreshingMedia, setIsRefreshingMedia] = useState(false);
  const autoRefreshedListsRef = useRef<Set<string>>(new Set());

  const refreshListMedia = useAction(api.media.refreshListMedia);
  const autoRefreshListMedia = useAction(api.media.autoRefreshListMedia);
  const acknowledgeListUpdates = useMutation(api.listItems.acknowledgeListUpdates);
  const refreshCooldown = useQuery(
    api.media.getRefreshCooldown,
    selectedListId ? { listId: selectedListId } : "skip"
  );

  // Sync user when they log in - ensure this completes before queries run
  useEffect(() => {
    if (isLoaded && user) {
      // Get email with fallback
      const email = user.emailAddresses[0]?.emailAddress;

      // Only sync if we have a valid email
      if (email && email.trim()) {
        syncUser({
          clerkId: user.id,
          email,
          name: user.fullName || undefined,
          avatarUrl: user.imageUrl || undefined,
        }).catch((error) => {
          // Silent fail for user sync - not critical for UX
          if (process.env.NODE_ENV === "development") {
            console.error("User sync failed:", error);
          }
        });
      } else {
        // No email - sync with placeholder
        syncUser({
          clerkId: user.id,
          email: `${user.id}@placeholder.local`,
          name: user.fullName || undefined,
          avatarUrl: user.imageUrl || undefined,
        }).catch((error) => {
          if (process.env.NODE_ENV === "development") {
            console.error("User sync failed:", error);
          }
        });
      }
    }
  }, [isLoaded, user, syncUser]);

  useEffect(() => {
    if (!refreshCooldown?.lastRefreshAt) return;

    const remaining =
      refreshCooldown.cooldownMs -
      (Date.now() - refreshCooldown.lastRefreshAt);
    if (remaining <= 0) return;

    const interval = setInterval(() => setRefreshTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [refreshCooldown?.lastRefreshAt, refreshCooldown?.cooldownMs]);

  const refreshCooldownRemainingMs = useMemo(() => {
    if (!refreshCooldown?.lastRefreshAt) return 0;
    return Math.max(
      0,
      refreshCooldown.cooldownMs - (refreshTick - refreshCooldown.lastRefreshAt)
    );
  }, [refreshCooldown, refreshTick]);

  const canRefreshMedia = refreshCooldownRemainingMs === 0 && !isRefreshingMedia;

  const lastUpdatedLabel = useMemo(() => {
    if (!refreshCooldown?.lastMediaRefreshAt) return null;
    return formatLastUpdated(refreshCooldown.lastMediaRefreshAt);
  }, [refreshCooldown?.lastMediaRefreshAt, refreshTick]);

  // Tick every minute so "Xm ago" stays fresh
  useEffect(() => {
    if (!refreshCooldown?.lastMediaRefreshAt) return;
    const interval = setInterval(() => setRefreshTick(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, [refreshCooldown?.lastMediaRefreshAt]);

  // Auto-refresh stale list metadata once per list visit (24h cooldown)
  useEffect(() => {
    if (!selectedListId || !refreshCooldown) return;

    const key = selectedListId.toString();
    if (autoRefreshedListsRef.current.has(key)) return;

    const { lastMediaRefreshAt, autoRefreshCooldownMs } = refreshCooldown;
    const stale =
      !lastMediaRefreshAt ||
      Date.now() - lastMediaRefreshAt >= autoRefreshCooldownMs;

    if (!stale) return;

    autoRefreshedListsRef.current.add(key);
    autoRefreshListMedia({ listId: selectedListId }).catch((error) => {
      if (process.env.NODE_ENV === "development") {
        console.error("Auto refresh failed:", error);
      }
    });
  }, [selectedListId, refreshCooldown, autoRefreshListMedia]);

  // Helper function to get list role
  function getListRole(
    list: {
      ownerId: string;
      members?: Array<{ clerkId: string; role: string }>;
    },
    userId: string | null | undefined
  ): "creator" | "admin" | "viewer" | null {
    if (!userId) return null;
    if (list.ownerId === userId) return "creator";
    const member = list.members?.find((m) => m.clerkId === userId);
    return (member?.role as "admin" | "viewer") ?? null;
  }

  // Group and sort lists by role
  const groupedLists = useMemo(() => {
    if (!lists || !user) return { creator: [], admin: [], viewer: [] };

    const grouped = {
      creator: [] as typeof lists,
      admin: [] as typeof lists,
      viewer: [] as typeof lists,
    };

    lists.forEach((list) => {
      const role = getListRole(list, user.id);
      if (role && grouped[role]) {
        grouped[role].push(list);
      }
    });

    // Sort each group by creation time (most recent first)
    // TODO: Update to use lastModified or lastAccessedAt when available
    Object.keys(grouped).forEach((key) => {
      grouped[key as keyof typeof grouped].sort(
        (a, b) => (b._creationTime || 0) - (a._creationTime || 0)
      );
    });

    return grouped;
  }, [lists, user]);

  // Get role badge styling - using scale-based utilities
  const getRoleBadgeStyles = (role: "creator" | "admin" | "viewer") => {
    const styles = {
      creator: {
        badge: "role-creator",
        section: "text-[var(--primary-600)] dark:text-[var(--primary-300)]",
        active: "bg-[var(--primary-100)] dark:bg-[var(--primary-700)] shadow-sm ring-1 ring-[var(--primary-600)]/20 dark:ring-[var(--primary-300)]/20",
        inactive: "hover:bg-muted/40 dark:hover:bg-muted/20",
      },
      admin: {
        badge: "role-admin",
        section: "text-[var(--info-600)] dark:text-[var(--info-300)]",
        active: "bg-[var(--info-100)] dark:bg-[var(--info-700)] shadow-sm ring-1 ring-[var(--info-600)]/20 dark:ring-[var(--info-300)]/20",
        inactive: "hover:bg-muted/40 dark:hover:bg-muted/20",
      },
      viewer: {
        badge: "role-viewer",
        section: "text-muted-foreground",
        active: "bg-muted shadow-sm ring-1 ring-border/30",
        inactive: "hover:bg-muted/40 dark:hover:bg-muted/20",
      },
    };
    return styles[role];
  };

  // Auto-select first list if available (prioritize by role: creator > admin > viewer)
  useEffect(() => {
    if (lists && lists.length > 0 && !selectedListId) {
      setTimeout(() => {
        const firstList =
          groupedLists.creator[0] ||
          groupedLists.admin[0] ||
          groupedLists.viewer[0];
        if (firstList) {
          setSelectedListId(firstList._id);
        }
      }, 0);
    }
  }, [lists, selectedListId, groupedLists]);

  // Get list items
  const listItems = useQuery(
    api.listItems.getListItems,
    selectedListId ? { listId: selectedListId } : "skip"
  );

  const unacknowledgedUpdates = useMemo(() => {
    if (!listItems || !refreshCooldown) return [];
    return collectUnacknowledgedUpdates(
      listItems,
      refreshCooldown.lastAcknowledgedAt
    );
  }, [listItems, refreshCooldown?.lastAcknowledgedAt]);

  const handleDismissUpdates = useCallback(async () => {
    if (!selectedListId) return;
    await acknowledgeListUpdates({ listId: selectedListId });
  }, [selectedListId, acknowledgeListUpdates]);


  const selectedList = lists?.find((list) => list._id === selectedListId);

  // Lets the add modal flag search results that are already in this list
  const existingItems = useMemo(() => {
    const map = new Map<string, ExistingListItem>();
    for (const item of listItems ?? []) {
      if (!item.media) continue;
      map.set(existingItemKey(item.media.type, item.media.tmdbId), {
        mediaId: item.mediaId,
        status: item.status,
      });
    }
    return map;
  }, [listItems]);
  const currentSort = selectedListId
    ? (sortByPerList[selectedListId.toString()] ?? "updated")
    : "updated";
  const setSort = (value: SortOption) => {
    if (!selectedListId) return;
    setSortByPerList((prev) => ({ ...prev, [selectedListId.toString()]: value }));
  };

  const today = todayLocalISO();

  const sortedItems = useMemo(() => {
    if (!listItems) return undefined;
    let items = [...listItems];

    items = items.filter((item) => item.media?.type === typeFilter);

    const priorityOrder = { high: 3, medium: 2, low: 1 };
    const sorters: Record<SortOption, (a: any, b: any) => number> = {
      updated: (a, b) => getLastActivityAt(b) - getLastActivityAt(a),
      added: (a, b) => (b._creationTime || 0) - (a._creationTime || 0),
      release: (a, b) => {
        const aDate = a.media?.releaseDate ? new Date(a.media.releaseDate).getTime() : 0;
        const bDate = b.media?.releaseDate ? new Date(b.media.releaseDate).getTime() : 0;
        return bDate - aDate;
      },
      rating: (a, b) => (b.rating || 0) - (a.rating || 0),
      alpha: (a, b) => (a.media?.title || "").localeCompare(b.media?.title || ""),
      priority: (a, b) => {
        const aP = a.priority ? priorityOrder[a.priority as keyof typeof priorityOrder] : 0;
        const bP = b.priority ? priorityOrder[b.priority as keyof typeof priorityOrder] : 0;
        return bP - aP;
      },
    };

    return items.sort(sorters[currentSort]);
  }, [listItems, currentSort, typeFilter]);

  // Hold the on-screen order while the user edits items in this view; it
  // re-sorts when they switch list, sort, type or tab (or reload).
  const stableItems = useStableOrder(
    sortedItems,
    `${selectedListId ?? ""}|${currentSort}|${typeFilter}|${activeTab}`
  );

  // Section grouping
  const sections = useMemo(() => {
    if (!stableItems) return undefined;
    return classifyDashboardItems(stableItems, today);
  }, [stableItems, today]);

  // Reset to sensible default tab when switching lists
  useEffect(() => {
    if (!sections || !selectedListId) return;
    const listKey = selectedListId.toString();
    if (tabInitializedForList === listKey) return;
    setActiveTab(getDefaultDashboardTab(sections, typeFilter));
    setTabInitializedForList(listKey);
  }, [sections, selectedListId, tabInitializedForList, typeFilter]);

  const showCurrentTab = typeFilter !== "movie";

  // After adding a title, jump to its card: switch to its type and tab,
  // scroll it into view and highlight it briefly.
  const [pendingRevealMediaId, setPendingRevealMediaId] =
    useState<Id<"media"> | null>(null);
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(
    null
  );

  const handleRevealMedia = useCallback(
    (mediaId: Id<"media">, type: TypeFilter) => {
      setTypeFilter(type);
      setPendingRevealMediaId(mediaId);
    },
    []
  );

  // Wait for the new item to arrive from the live query, then reveal it
  useEffect(() => {
    if (!pendingRevealMediaId || !sections || !stableItems) return;
    const item = stableItems.find((i) => i.mediaId === pendingRevealMediaId);
    if (!item) return;
    const tab = findDashboardTab(sections, item._id);
    if (!tab) return;
    setActiveTab(tab);
    setHighlightedItemId(item._id);
    setPendingRevealMediaId(null);
  }, [pendingRevealMediaId, sections, stableItems]);

  useEffect(() => {
    if (!highlightedItemId) return;
    // The card may need a frame or two to mount (tab switch, section opening)
    let frame = 0;
    let attempts = 0;
    const tryScroll = () => {
      const el = document.querySelector(
        `[data-list-item-id="${highlightedItemId}"]`
      );
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      } else if (attempts++ < 20) {
        frame = requestAnimationFrame(tryScroll);
      }
    };
    frame = requestAnimationFrame(tryScroll);
    const clear = setTimeout(() => setHighlightedItemId(null), 2500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(clear);
    };
  }, [highlightedItemId]);

  // Drop a pending reveal if the user switches lists before it lands
  useEffect(() => {
    setPendingRevealMediaId(null);
    setHighlightedItemId(null);
  }, [selectedListId]);

  const tabCounts = useMemo(() => {
    if (!sections) return undefined;
    return {
      current: sections.watchingNow.length + sections.awaitingRelease.length,
      havent_started: getHaventStartedCount(sections),
      finished: sections.finished.length,
    };
  }, [sections]);

  // Movies have no "current" bucket — keep tab selection valid
  useEffect(() => {
    if (!showCurrentTab && activeTab === "current") {
      setActiveTab("havent_started");
    }
  }, [showCurrentTab, activeTab]);

  const currentRole = useMemo(() => {
    if (!selectedList || !user) return null;

    if (selectedList.ownerId === user.id) {
      return "creator";
    }

    const member = selectedList.members?.find((m) => m.clerkId === user.id);

    return member?.role ?? null;
  }, [selectedList, user]);

  const canEdit = currentRole === "creator" || currentRole === "admin";

  const handleDeleteList = async () => {
    if (!selectedList) return;

    await deleteList({ listId: selectedList._id });

    const remainingLists = lists?.filter((l) => l._id !== selectedList._id);

    setSelectedListId(remainingLists?.[0]?._id ?? null);
  };

  const handleCreateList = async () => {
    if (!newListName.trim()) return;

    const listId = await createList({
      name: newListName,
      description: newListDescription || undefined,
    });

    // Clear form fields
    setNewListName("");
    setNewListDescription("");

    // Close the dialog
    setIsCreateListOpen(false);

    // Select the newly created list
    setSelectedListId(listId);
  };

  const handleRefreshMedia = async () => {
    if (!selectedListId || !canRefreshMedia) return;

    setIsRefreshingMedia(true);
    try {
      const result = await refreshListMedia({ listId: selectedListId });
      const { toast } = await import("sonner");
      toast.success(
        result.scheduled === 0
          ? "List is empty — nothing to refresh"
          : `Refreshing ${result.scheduled} title${result.scheduled === 1 ? "" : "s"} from TMDB`
      );
    } catch (error) {
      const { toast } = await import("sonner");
      const message =
        error instanceof Error ? error.message : "Failed to refresh media";
      toast.error(message);
    } finally {
      setIsRefreshingMedia(false);
    }
  };

  const refreshButtonTitle = canRefreshMedia
    ? "Refresh titles from TMDB"
    : `Available in ${Math.ceil(refreshCooldownRemainingMs / 1000)}s`;

  const handleExportCSV = async () => {
    if (!selectedListId) return;

    try {
      const exportData = await convex.query(api.listItems.exportListItems, {
        listId: selectedListId,
      });

      const csv = convertToCSV(exportData);
      const filename = generateFilename(exportData.listName);
      downloadFile(csv, filename);

      // Show success toast
      const { toast } = await import("sonner");
      toast.success("List exported successfully");
    } catch (error) {
      const { toast } = await import("sonner");
      toast.error("Failed to export list");
      console.error("Export error:", error);
    }
  };

  const renderSections = () => {
    if (sections === undefined) {
      // Loading
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <MediaCardSkeleton key={i} size="small" />
          ))}
        </div>
      );
    }

    const totalItems =
      sections.watchingNow.length +
      sections.awaitingRelease.length +
      getHaventStartedCount(sections) +
      sections.finished.length;

    if (totalItems === 0) {
      return (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>Nothing here yet</CardTitle>
            <CardDescription>
              {`No ${typeFilter === "movie" ? "movies" : "TV shows"} in this list yet.`}
            </CardDescription>
          </CardHeader>
        </Card>
      );
    }

    const currentCount =
      sections.watchingNow.length + sections.awaitingRelease.length;

    const newSeasonIds = new Set<string>(
      sections.watchingNow
        .filter((e) => e.newSeason)
        .map((e) => e.item._id)
    );

    const watchingNowItems = sections.watchingNow.map((e) => e.item);
    const awaitingReleaseItems = sections.awaitingRelease.map((e) => e.item);
    const comingSoonItems = sections.haventStartedComingSoon.map((e) => e.item);
    const haventStartedCount = getHaventStartedCount(sections);
    const containsHighlight = (items: ListItemWithMedia[]) =>
      highlightedItemId !== null &&
      items.some((i) => i._id === highlightedItemId);

    return (
      <>
        {showCurrentTab && (
        <TabsContent value="current" className="mt-0 space-y-6">
          {unacknowledgedUpdates.length > 0 && (
            <UpdatesBanner
              updates={unacknowledgedUpdates}
              onDismiss={handleDismissUpdates}
            />
          )}
          {currentCount === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              Nothing in progress. Shows you&apos;re watching or waiting on will appear here.
            </p>
          ) : (
            <>
              {sections.watchingNow.length > 0 && (
                <WatchSubSection
                  title="Watching Now"
                  forceOpen={containsHighlight(watchingNowItems)}
                  count={sections.watchingNow.length}
                  defaultOpen={true}
                >
                  <div className="pt-2">
                    <DashboardCardGrid
                      items={watchingNowItems}
                      canEdit={canEdit}
                      newSeasonIds={newSeasonIds}
                      highlightedId={highlightedItemId}
                    />
                  </div>
                </WatchSubSection>
              )}
              {sections.awaitingRelease.length > 0 && (
                <WatchSubSection
                  title="Awaiting Release"
                  forceOpen={containsHighlight(awaitingReleaseItems)}
                  count={sections.awaitingRelease.length}
                  defaultOpen={true}
                >
                  <div className="pt-2">
                    <DashboardCardGrid
                      items={awaitingReleaseItems}
                      canEdit={canEdit}
                      highlightedId={highlightedItemId}
                    />
                  </div>
                </WatchSubSection>
              )}
            </>
          )}
        </TabsContent>
        )}

        <TabsContent value="havent_started" className="mt-0 space-y-6">
          {unacknowledgedUpdates.some(
            (u) =>
              u.change.type === "movie_released" ||
              u.change.type === "release_date_changed"
          ) && (
            <UpdatesBanner
              updates={unacknowledgedUpdates.filter(
                (u) =>
                  u.change.type === "movie_released" ||
                  u.change.type === "release_date_changed"
              )}
              onDismiss={handleDismissUpdates}
            />
          )}
          {haventStartedCount === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              No unwatched items on your list.
            </p>
          ) : (
            <>
              {sections.haventStartedReady.length > 0 && (
                <WatchSubSection
                  title="Ready to Watch"
                  forceOpen={containsHighlight(sections.haventStartedReady)}
                  count={sections.haventStartedReady.length}
                  defaultOpen={true}
                >
                  <div className="pt-2">
                    <DashboardCardGrid
                      items={sections.haventStartedReady}
                      canEdit={canEdit}
                      highlightedId={highlightedItemId}
                    />
                  </div>
                </WatchSubSection>
              )}
              {sections.haventStartedComingSoon.length > 0 && (
                <WatchSubSection
                  title="Coming Soon"
                  forceOpen={containsHighlight(comingSoonItems)}
                  count={sections.haventStartedComingSoon.length}
                  defaultOpen={true}
                >
                  <div className="pt-2">
                    <DashboardCardGrid
                      items={comingSoonItems}
                      canEdit={canEdit}
                      highlightedId={highlightedItemId}
                    />
                  </div>
                </WatchSubSection>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="finished" className="mt-0">
          {sections.finished.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              Nothing finished yet.
            </p>
          ) : (
            <DashboardCardGrid
              items={sections.finished}
              canEdit={canEdit}
              highlightedId={highlightedItemId}
            />
          )}
        </TabsContent>
      </>
    );
  };

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        Please sign in
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full bg-background text-foreground overflow-hidden">
      {/* Sidebar - fixed to side, has its own scroll if needed */}
      <div
        className={`fixed inset-y-0 left-0 z-30 border-r bg-sidebar text-sidebar-foreground transition-all duration-200 md:static md:translate-x-0 ${isSidebarOpen ? "translate-x-0" : "-translate-x-full"
          } ${isSidebarCollapsed ? "md:w-16" : "md:w-72"} w-72 flex flex-col h-dvh md:h-full shrink-0`}
      >
        <div className="flex items-center justify-between bg-gradient-to-b from-sidebar/50 to-transparent px-4 py-4 pb-6">
          {!isSidebarCollapsed && (
            <div>
              <div className="text-sm uppercase tracking-wide text-muted-foreground">
                Lists
              </div>
              <div className="text-lg font-semibold">Watch List</div>
            </div>
          )}
          {/* Mobile close button */}
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setIsSidebarOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
          {/* Desktop collapse/expand button */}
          <Button
            variant="ghost"
            size="icon"
            className={`hidden md:flex ${isSidebarCollapsed ? "mx-auto" : ""}`}
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isSidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </Button>
        </div>

        <div className={`py-3 pb-5 mb-3 ${isSidebarCollapsed ? "px-2" : "px-4"}`}>
          <Button
            variant="outline"
            className="w-full"
            size={isSidebarCollapsed ? "icon" : "default"}
            onClick={() => setIsCreateListOpen(true)}
            title={isSidebarCollapsed ? "Create List" : undefined}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={isSidebarCollapsed ? "" : "mr-2"}
            >
              <line x1="12" x2="12" y1="5" y2="19" />
              <line x1="5" x2="19" y1="12" y2="12" />
            </svg>
            {!isSidebarCollapsed && "Create List"}
          </Button>
        </div>

        <div className={`flex-1 min-h-0 overflow-y-auto ${isSidebarCollapsed ? "p-2" : "p-3"}`}>
          <div className="space-y-4">
            {/* Creator Lists */}
            {groupedLists.creator.length > 0 && (
              <div className="space-y-2">
                {!isSidebarCollapsed && (
                  <div className={`text-xs font-semibold uppercase tracking-wider px-2 ${getRoleBadgeStyles("creator").section}`}>
                    Created by You
                  </div>
                )}
                {groupedLists.creator.map((list, index) => {
                  const listRole = getListRole(list, user?.id);
                  const isCreator = list.ownerId === user?.id;
                  const roleStyles = getRoleBadgeStyles("creator");
                  return (
                    <div key={list._id}>
                      {index > 0 && !isSidebarCollapsed && (
                        <div className="h-2" />
                      )}
                      <div
                        className={`w-full rounded-lg transition-all flex items-start gap-2 ${isSidebarCollapsed ? "p-2 justify-center" : "px-3 py-3"
                          } ${selectedListId === list._id
                            ? roleStyles.active
                            : roleStyles.inactive
                          }`}
                      >
                        <button
                          onClick={() => {
                            setSelectedListId(list._id);
                            setIsSidebarOpen(false);
                          }}
                          className={`text-left cursor-pointer flex items-start gap-1.5 ${isSidebarCollapsed ? "flex-col items-center" : "flex-1 flex-col min-w-0"
                            }`}
                          title={isSidebarCollapsed ? list.name : undefined}
                        >
                          {isSidebarCollapsed ? (
                            <div className="w-8 h-8 rounded-full bg-[var(--primary-600)] dark:bg-[var(--primary-400)] text-[var(--neutral-50)] dark:text-[var(--neutral-800)] flex items-center justify-center font-bold text-sm shadow-sm">
                              {list.name.charAt(0).toUpperCase()}
                            </div>
                          ) : (
                            <>
                              <div className="w-full font-medium truncate">{list.name}</div>

                              {list.description && (
                                <div className="w-full text-sm text-muted-foreground line-clamp-2">
                                  {list.description}
                                </div>
                              )}
                            </>
                          )}
                        </button>

                        {isCreator && !isSidebarCollapsed && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground flex-shrink-0 rounded-md group"
                                title="Delete list"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Trash className="h-4 w-4 transition-colors group-hover:text-[var(--danger-600)] dark:group-hover:text-[var(--danger-400)]" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete List</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This will permanently delete &ldquo;{list.name}&rdquo; and all items. This cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => {
                                    if (selectedListId === list._id) {
                                      handleDeleteList();
                                    } else {
                                      deleteList({ listId: list._id });
                                    }
                                  }}
                                  disabled={isDeletingList}
                                >
                                  <Trash className="h-3 w-3 mr-1" />
                                  {isDeletingList ? "Deleting..." : "Delete"}
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Admin Lists */}
            {groupedLists.admin.length > 0 && (
              <div className="space-y-2">
                {!isSidebarCollapsed && (
                  <div className={`text-xs font-semibold uppercase tracking-wider px-2 ${getRoleBadgeStyles("admin").section}`}>
                    Admin Access
                  </div>
                )}
                {groupedLists.admin.map((list, index) => {
                  const roleStyles = getRoleBadgeStyles("admin");
                  return (
                    <div key={list._id}>
                      {index > 0 && !isSidebarCollapsed && (
                        <div className="h-2" />
                      )}
                      <div
                        className={`w-full rounded-lg transition-all flex items-start gap-2 ${isSidebarCollapsed ? "p-2 justify-center" : "px-3 py-3"
                          } ${selectedListId === list._id
                            ? roleStyles.active
                            : roleStyles.inactive
                          }`}
                      >
                        <button
                          onClick={() => {
                            setSelectedListId(list._id);
                            setIsSidebarOpen(false);
                          }}
                          className={`text-left cursor-pointer flex items-start gap-1.5 ${isSidebarCollapsed ? "flex-col items-center" : "flex-1 flex-col min-w-0"
                            }`}
                          title={isSidebarCollapsed ? list.name : undefined}
                        >
                          {isSidebarCollapsed ? (
                            <div className="w-8 h-8 rounded-full bg-[var(--info-600)] dark:bg-[var(--info-400)] text-[var(--neutral-50)] dark:text-[var(--neutral-800)] flex items-center justify-center font-bold text-sm shadow-sm">
                              {list.name.charAt(0).toUpperCase()}
                            </div>
                          ) : (
                            <>
                              <div className="w-full font-medium truncate">{list.name}</div>

                              {list.description && (
                                <div className="w-full text-sm text-muted-foreground line-clamp-2">
                                  {list.description}
                                </div>
                              )}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Viewer Lists */}
            {groupedLists.viewer.length > 0 && (
              <div className="space-y-2">
                {!isSidebarCollapsed && (
                  <div className={`text-xs font-semibold uppercase tracking-wider px-2 ${getRoleBadgeStyles("viewer").section}`}>
                    View Only
                  </div>
                )}
                {groupedLists.viewer.map((list, index) => {
                  const roleStyles = getRoleBadgeStyles("viewer");
                  return (
                    <div key={list._id}>
                      {index > 0 && !isSidebarCollapsed && (
                        <div className="h-2" />
                      )}
                      <div
                        className={`w-full rounded-lg transition-all flex items-start gap-2 ${isSidebarCollapsed ? "p-2 justify-center" : "px-3 py-3"
                          } ${selectedListId === list._id
                            ? roleStyles.active
                            : roleStyles.inactive
                          }`}
                      >
                        <button
                          onClick={() => {
                            setSelectedListId(list._id);
                            setIsSidebarOpen(false);
                          }}
                          className={`text-left cursor-pointer flex items-start gap-1.5 ${isSidebarCollapsed ? "flex-col items-center" : "flex-1 flex-col min-w-0"
                            }`}
                          title={isSidebarCollapsed ? list.name : undefined}
                        >
                          {isSidebarCollapsed ? (
                            <div className="w-8 h-8 rounded-full bg-[var(--neutral-300)] dark:bg-[var(--neutral-600)] text-[var(--neutral-800)] dark:text-[var(--neutral-100)] flex items-center justify-center font-bold text-sm shadow-sm">
                              {list.name.charAt(0).toUpperCase()}
                            </div>
                          ) : (
                            <>
                              <div className="w-full font-medium truncate">{list.name}</div>

                              {list.description && (
                                <div className="w-full text-sm text-muted-foreground line-clamp-2">
                                  {list.description}
                                </div>
                              )}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Backdrop for mobile sidebar */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/40 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Main Content Area - fixed header, scrollable media list. The Tabs
          root spans both so the tab list can sit in the fixed header. */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as DashboardTab)}
        className="flex-1 flex flex-col h-full min-h-0 overflow-hidden min-w-0 bg-background/50"
      >
        {/* HEADER - fixed at top. Mobile: title row + tabs row, with the
            occasional actions in an overflow menu. Desktop: full toolbar. */}
        <div className="shrink-0 z-20 bg-background/95 backdrop-blur-sm">
          <div className="bg-card/80 dark:bg-card/60">
            <div className="flex items-center justify-between gap-2 md:gap-3 px-2 py-2 md:px-4 md:py-3">
              <div className="flex items-center gap-1 md:gap-3 min-w-0">
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden shrink-0"
                  onClick={() => setIsSidebarOpen(true)}
                  aria-label="Open lists"
                >
                  <Menu className="h-5 w-5" />
                </Button>
                <div className="text-lg font-semibold truncate">
                  {selectedList?.name ?? "Select a list"}
                </div>
              </div>

              {/* Mobile actions */}
              <div className="flex md:hidden items-center gap-1.5 shrink-0">
                {selectedList && (
                  <div
                    className="flex items-center rounded-md border border-border bg-muted/30 p-0.5 gap-0.5"
                    role="group"
                    aria-label="Media type"
                  >
                    {TYPE_FILTER_OPTIONS.map(({ value, label, icon: Icon }) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setTypeFilter(value)}
                        className={cn(
                          "inline-flex h-8 w-11 items-center justify-center rounded transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                          typeFilter === value
                            ? "bg-background text-foreground shadow-sm"
                            : "cursor-pointer text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                        )}
                        title={label}
                        aria-label={label}
                        aria-pressed={typeFilter === value}
                      >
                        <Icon className="h-4 w-4" />
                      </button>
                    ))}
                  </div>
                )}
                {canEdit && (
                  <Button
                    onClick={() => setIsAddModalOpen(true)}
                    size="icon"
                    className="h-9 w-9"
                    title="Add media"
                    aria-label="Add media"
                  >
                    <Plus className="h-[18px] w-[18px]" />
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9"
                      aria-label="More actions"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    {selectedList && (
                      <>
                        {canEdit && (
                          <>
                            <DropdownMenuItem onSelect={() => setIsEditListDialogOpen(true)}>
                              <Edit2 />
                              Edit list
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setIsShareListOpen(true)}>
                              <Users />
                              Manage members
                            </DropdownMenuItem>
                          </>
                        )}
                        <DropdownMenuItem
                          onSelect={handleRefreshMedia}
                          disabled={!canRefreshMedia}
                        >
                          <RefreshCw className={cn(isRefreshingMedia && "animate-spin")} />
                          <span className="flex-1">
                            {refreshCooldownRemainingMs > 0
                              ? `Refresh (${Math.ceil(refreshCooldownRemainingMs / 1000)}s)`
                              : "Refresh from TMDB"}
                          </span>
                          {lastUpdatedLabel && (
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {lastUpdatedLabel}
                            </span>
                          )}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={handleExportCSV}>
                          <Download />
                          Export
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                      </>
                    )}
                    {selectedList && typeFilter === "tv" && (
                      <>
                        <DropdownMenuLabel>TV check-off</DropdownMenuLabel>
                        <DropdownMenuRadioGroup
                          value={tvMode}
                          onValueChange={(v) => setTvMode(v as TvTrackingMode)}
                        >
                          {TV_MODE_OPTIONS.map(({ value, label }) => (
                            <DropdownMenuRadioItem key={value} value={value}>
                              {label}
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                        <DropdownMenuSeparator />
                      </>
                    )}
                    <DropdownMenuLabel>Theme</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={theme}
                      onValueChange={(v) => setTheme(v as ThemeOption)}
                    >
                      {THEME_OPTIONS.map(({ value, label }) => (
                        <DropdownMenuRadioItem key={value} value={value}>
                          {label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Desktop actions */}
              <div className="hidden md:flex items-center gap-2">
                {canEdit && selectedList && (
                  <Button variant="outline" onClick={() => setIsEditListDialogOpen(true)}>
                    <Edit2 className="h-4 w-4 mr-2" />
                    Edit
                  </Button>
                )}
                {canEdit && selectedList && (
                  <Button variant="outline" onClick={() => setIsShareListOpen(true)}>
                    <Users className="h-4 w-4 mr-2" />
                    Manage Members
                  </Button>
                )}
                {selectedList && (
                  <>
                    {lastUpdatedLabel && (
                      <span className="hidden lg:inline text-xs text-muted-foreground tabular-nums mr-1">
                        Updated {lastUpdatedLabel}
                      </span>
                    )}
                    <Button
                      variant="outline"
                      onClick={handleRefreshMedia}
                      disabled={!canRefreshMedia}
                      title={refreshButtonTitle}
                    >
                      <RefreshCw
                        className={cn("mr-2 h-4 w-4", isRefreshingMedia && "animate-spin")}
                      />
                      {refreshCooldownRemainingMs > 0
                        ? `Refresh (${Math.ceil(refreshCooldownRemainingMs / 1000)}s)`
                        : "Refresh"}
                    </Button>
                    <Button variant="outline" onClick={handleExportCSV}>
                      <Download className="mr-2 h-4 w-4" />
                      Export
                    </Button>
                  </>
                )}
                {canEdit && (
                  <Button onClick={() => setIsAddModalOpen(true)}>
                    <Plus className="mr-2 h-4 w-4" />
                    Add Media
                  </Button>
                )}
                <ThemeToggle />
              </div>
            </div>

            {/* Desktop toolbar - sort, TV mode, type filter */}
            {selectedList && (
              <div className="hidden md:block px-6 py-2 border-t border-border">
                <div className="flex flex-wrap items-center gap-2">
                  {selectedList.description && (
                    <p className="w-full text-xs text-muted-foreground mb-1">
                      {selectedList.description}
                    </p>
                  )}
                  <div className="flex items-center gap-1.5">
                    <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
                    <Select value={currentSort} onValueChange={(v) => setSort(v as SortOption)}>
                      <SelectTrigger className="h-8 w-[156px] text-xs">
                        <SelectValue placeholder="Sort by" />
                      </SelectTrigger>
                      <SelectContent>
                        {SORT_OPTIONS.map(({ value, label }) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center rounded-lg border border-border bg-muted/30 p-1 gap-1">
                    {TYPE_FILTER_OPTIONS.map(({ value, label, icon: Icon }) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setTypeFilter(value)}
                        className={cn(
                          "inline-flex items-center justify-center gap-2 rounded-md px-5 py-2.5 text-sm font-medium transition-colors",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                          typeFilter === value
                            ? "bg-background text-foreground shadow-sm"
                            : "cursor-pointer text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                        )}
                        title={label}
                        aria-label={label}
                        aria-pressed={typeFilter === value}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                  {typeFilter === "tv" && (
                    <div
                      className="flex items-center rounded-md border border-border bg-muted/30 p-0.5 gap-0.5"
                      role="group"
                      aria-label="TV tracking mode"
                    >
                      {TV_MODE_OPTIONS.map(({ value, label, title }) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setTvMode(value)}
                          className={cn(
                            "rounded px-2.5 h-7 text-xs font-medium transition-colors",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
                            tvMode === value
                              ? "bg-background text-foreground shadow-sm"
                              : "cursor-pointer text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                          )}
                          title={title}
                          aria-pressed={tvMode === value}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Section tabs (+ sort on mobile) - pinned in the fixed header */}
            {selectedList && (
              <div className="flex items-center gap-2 px-2 pb-2 md:px-6">
                <TabsList
                  className={cn(
                    "flex-1 md:flex-none grid md:inline-flex h-auto md:h-9 p-1 gap-1",
                    showCurrentTab ? "grid-cols-3" : "grid-cols-2"
                  )}
                >
                  {showCurrentTab && (
                    <TabsTrigger value="current" className="text-xs sm:text-sm px-2 sm:px-3">
                      Current
                      {(tabCounts?.current ?? 0) > 0 && (
                        <span className="ml-1.5 text-[10px] tabular-nums text-muted-foreground">
                          {tabCounts?.current}
                        </span>
                      )}
                    </TabsTrigger>
                  )}
                  <TabsTrigger value="havent_started" className="text-xs sm:text-sm px-2 sm:px-3">
                    Haven&apos;t Started
                    {(tabCounts?.havent_started ?? 0) > 0 && (
                      <span className="ml-1.5 text-[10px] tabular-nums text-muted-foreground">
                        {tabCounts?.havent_started}
                      </span>
                    )}
                  </TabsTrigger>
                  <TabsTrigger value="finished" className="text-xs sm:text-sm px-2 sm:px-3">
                    Finished
                    {(tabCounts?.finished ?? 0) > 0 && (
                      <span className="ml-1.5 text-[10px] tabular-nums text-muted-foreground">
                        {tabCounts?.finished}
                      </span>
                    )}
                  </TabsTrigger>
                </TabsList>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="md:hidden relative h-9 w-9 shrink-0"
                      aria-label={`Sort: ${SORT_OPTIONS.find((o) => o.value === currentSort)?.label}`}
                    >
                      <ArrowUpDown className="h-4 w-4" />
                      {currentSort !== "updated" && (
                        <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[var(--primary-500)]" />
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={currentSort}
                      onValueChange={(v) => setSort(v as SortOption)}
                    >
                      {SORT_OPTIONS.map(({ value, label }) => (
                        <DropdownMenuRadioItem key={value} value={value}>
                          {label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
        </div>

        {/* Embellished separator between header and content */}
        <div className="relative shrink-0 z-20">
          <div className="h-px bg-gradient-to-r from-transparent via-[var(--primary-400)]/60 to-transparent header-separator-glow"></div>
          <div className="h-px bg-gradient-to-r from-transparent via-[var(--info-400)]/30 to-transparent"></div>
          <div className="h-[3px] bg-gradient-to-r from-transparent via-[var(--primary-400)]/10 to-transparent blur-sm"></div>
        </div>

        {/* SCROLLABLE MEDIA CONTENT AREA */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
          {!isLoaded ? (
            // Show skeletons inside the dashboard layout while user/data load
            <div className="px-4 py-5 md:px-6">
              <div className="sm:columns-2 lg:columns-3 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="break-inside-avoid mb-3">
                    <MediaCardSkeleton size="small" />
                  </div>
                ))}
              </div>
            </div>
          ) : selectedList ? (
            <div>
              <div className="px-3 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] md:px-6 md:pt-5 md:pb-8">
                {renderSections()}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center px-4 py-20 min-h-full">
              <Card className="max-w-lg w-full border-dashed">
                <CardHeader>
                  <CardTitle>Welcome to your watch lists</CardTitle>
                  <CardDescription>
                    Create your first list to start tracking movies and shows. You
                    can add items from TMDB search once a list exists.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex gap-3">
                  <Button onClick={() => setIsCreateListOpen(true)}>
                    Create List
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setIsAddModalOpen(true)}
                    disabled
                  >
                    Add Media
                  </Button>
                </CardContent>
              </Card>
            </div>
          )}
        </div>

        <AddMediaModal
          open={isAddModalOpen && canEdit}
          onOpenChange={setIsAddModalOpen}
          listId={selectedListId}
          listName={selectedList?.name}
          existingItems={existingItems}
          onReveal={handleRevealMedia}
        />

        <Dialog open={isCreateListOpen} onOpenChange={setIsCreateListOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New List</DialogTitle>
              <DialogDescription>
                Create a new list to organize your movies and TV shows.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div>
                <label className="text-sm font-medium">List Name</label>
                <Input
                  placeholder="My Watch List"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleCreateList();
                    }
                  }}
                />
              </div>
              <div>
                <label className="text-sm font-medium">
                  Description (Optional)
                </label>
                <Input
                  placeholder="A list of shows I want to binge"
                  value={newListDescription}
                  onChange={(e) => setNewListDescription(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleCreateList();
                    }
                  }}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setIsCreateListOpen(false)}
                >
                  Cancel
                </Button>
                <Button onClick={handleCreateList} disabled={!newListName.trim()}>
                  Create
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
        <ShareListDialog
          listId={selectedListId ?? ("" as Id<"lists">)}
          listName={selectedList?.name}
          open={isShareListOpen && canEdit}
          onOpenChange={setIsShareListOpen}
        />
        <EditListDialog
          listId={selectedListId ?? ("" as Id<"lists">)}
          initialName={selectedList?.name ?? ""}
          initialDescription={selectedList?.description}
          open={isEditListDialogOpen && !!canEdit && !!selectedList}
          onOpenChange={setIsEditListDialogOpen}
        />
      </Tabs>
    </div>
  );
}
