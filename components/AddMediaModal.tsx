"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Image from "next/image";
import { useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Id } from "@/convex/_generated/dataModel";
import { useMutationWithError } from "@/lib/hooks/useMutationWithError";
import { getMediaBlurPlaceholder } from "@/lib/image-utils";
import { cn } from "@/lib/utils";
import { ArrowRight, Check, Film, Loader2, Plus, Search, Tv } from "lucide-react";
import { toast } from "sonner";
import { SearchResultSkeleton } from "./media-card/SearchResultSkeleton";
import {
  StatusValue,
  statusColors,
  statusLabels,
} from "./media-card/types";

function isAlreadyInList(error: Error) {
  return error.message.includes("already exists in this list");
}

interface AddMediaModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: Id<"lists"> | null;
  listName?: string;
  /** Titles already in the list, keyed by existingItemKey(type, tmdbId). */
  existingItems?: Map<string, ExistingListItem>;
  /** Called to show a title in the list: after adding it, or to view one already there. */
  onReveal?: (mediaId: Id<"media">, type: "movie" | "tv") => void;
}

export type ExistingListItem = {
  mediaId: Id<"media">;
  status: StatusValue;
};

/** TMDB ids are only unique per type, so key by both. */
export function existingItemKey(type: string, tmdbId: number) {
  return `${type}:${tmdbId}`;
}

export function AddMediaModal({
  open,
  onOpenChange,
  listId,
  listName,
  existingItems,
  onReveal,
}: AddMediaModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<any | null>(null);
  const [addingId, setAddingId] = useState<number | null>(null);
  const [visibleCount, setVisibleCount] = useState(12);

  // Ref to store the debounce timeout
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const searchTMDB = useAction(api.tmdb.searchTMDB);
  const getOrCreateMedia = useAction(api.media.getOrCreateMedia);
  const { mutate: addListItem } = useMutationWithError(api.listItems.addListItem, {
      successMessage: "Added to list",
      // Handled below: jump to the existing item instead of erroring
      onError: (error) => isAlreadyInList(error),
    });

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;

    setIsSearching(true);

    try {
      const results = await searchTMDB({
        query: searchQuery,
      });

      setSearchResults(results || []);
      setVisibleCount(12);
    } catch {
      // Intentionally silent — search failure is non-fatal
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  // Debounced search handler
  const handleSearchInputChange = useCallback((value: string) => {
    setSearchQuery(value);

    // Clear existing timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Don't search if query is empty
    if (!value.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    // Set loading state immediately for better UX
    setIsSearching(true);

    // Set new timer - search after 500ms of no typing
    debounceTimerRef.current = setTimeout(async () => {
      try {
        const results = await searchTMDB({
          query: value,
        });

        setSearchResults(results || []);
        setVisibleCount(12);
      } catch {
        // Intentionally silent — search failure is non-fatal
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 500);
  }, [searchTMDB]);

  const handleAdd = async (item: any) => {
    if (!listId || addingId !== null) return;
    setAddingId(item.id);

    const type = item.media_type === "movie" ? "movie" : "tv";
    let mediaId: Id<"media">;
    try {
      mediaId = await getOrCreateMedia({
        tmdbId: item.id,
        type,
      });
    } catch {
      toast.error("Couldn't load this title. Try again.");
      setAddingId(null);
      return;
    }

    try {
      await addListItem({ listId, mediaId });
    } catch (err) {
      if (!(err instanceof Error && isAlreadyInList(err))) {
        // useMutationWithError already shows a toast
        setAddingId(null);
        return;
      }
      toast.info("Already in this list");
    }

    setAddingId(null);
    onOpenChange(false);
    setSearchQuery("");
    setSearchResults([]);
    setSelectedMedia(null);
    onReveal?.(mediaId, type);
  };

  const handleView = (item: any, existing: ExistingListItem) => {
    onOpenChange(false);
    setSearchQuery("");
    setSearchResults([]);
    setSelectedMedia(null);
    onReveal?.(existing.mediaId, item.media_type === "movie" ? "movie" : "tv");
  };

  const getMediaTitle = (item: any) => {
    return item.title || item.name || "Unknown";
  };

  const getSeasonCount = (item: any) => {
    return (
      item.number_of_seasons ??
      item.season_count ??
      item.seasons?.length ??
      null
    );
  };

  const getMediaImage = (item: any) => {
    if (item.poster_path) {
      return `https://image.tmdb.org/t/p/w154${item.poster_path}`;
    }
    if (item.backdrop_path) {
      return `https://image.tmdb.org/t/p/w300${item.backdrop_path}`;
    }
    return null;
  };

  const getMediaYear = (item: any) => {
    const dateString = item.release_date || item.first_air_date;
    if (!dateString) return null;
    const year = new Date(dateString).getFullYear();
    return Number.isNaN(year) ? null : year;
  };

  const paginatedResults = searchResults.slice(0, visibleCount);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex flex-col w-[calc(100vw-1rem)] max-w-lg sm:max-w-xl h-[85dvh] sm:h-[min(80vh,720px)] overflow-hidden p-3 sm:p-5 gap-3">
        <DialogHeader className="min-w-0 pr-8 text-left gap-0.5">
          <span className="text-xs text-muted-foreground">Adding to</span>
          <DialogTitle className="truncate">{listName ?? "List"}</DialogTitle>
          <DialogDescription className="sr-only">
            Search for a movie or TV show to add to this list.
          </DialogDescription>
        </DialogHeader>

        <div className="relative shrink-0 min-w-0">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"
            aria-hidden
          />
          <Input
            autoFocus
            enterKeyHint="search"
            className="pl-9 pr-9 border shadow-none focus-visible:ring-0 focus-visible:border-primary/60"
            placeholder="Search movies & TV"
            aria-label="Search movies and TV shows"
            value={searchQuery}
            onChange={(e) => handleSearchInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (debounceTimerRef.current) {
                  clearTimeout(debounceTimerRef.current);
                }
                handleSearch();
              }
            }}
          />
          {isSearching && (
            <Loader2
              className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground"
              aria-label="Searching"
            />
          )}
        </div>

        <div className="flex-1 min-h-0 min-w-0 -mx-1 px-1 overflow-y-auto overflow-x-hidden">
          {isSearching && searchResults.length === 0 ? (
            <div className="space-y-2 w-full min-w-0">
              {Array.from({ length: 6 }).map((_, i) => (
                <SearchResultSkeleton key={i} />
              ))}
            </div>
          ) : searchResults.length > 0 ? (
            <div className="space-y-2 pb-1 w-full min-w-0">
              {paginatedResults
                .filter(
                  (item) =>
                    item.media_type === "movie" || item.media_type === "tv"
                )
                .map((item) => {
                  const seasonCount = getSeasonCount(item);
                  const isSelected = selectedMedia?.id === item.id;
                  const isAdding = addingId === item.id;
                  const isMovie = item.media_type === "movie";
                  const imageUrl = getMediaImage(item);
                  const year = getMediaYear(item);
                  const existing = existingItems?.get(
                    existingItemKey(item.media_type, item.id)
                  );

                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      className={cn(
                        "surface-card w-full min-w-0 text-left transition-colors cursor-pointer outline-none",
                        "flex items-center gap-2.5 px-2 py-1.5",
                        "focus-visible:bg-muted/40",
                        isSelected ? "bg-primary/5" : "hover:bg-muted/40"
                      )}
                      onClick={() => setSelectedMedia(item)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedMedia(item);
                        }
                      }}
                    >
                      <div className="relative flex-shrink-0 w-11 aspect-[2/3] rounded-md bg-muted overflow-hidden">
                        {imageUrl ? (
                          <Image
                            src={imageUrl}
                            alt={getMediaTitle(item)}
                            fill
                            className="object-contain"
                            sizes="44px"
                            placeholder="blur"
                            blurDataURL={getMediaBlurPlaceholder(
                              isMovie ? "movie" : "tv"
                            )}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                            {isMovie ? (
                              <Film className="h-4 w-4" />
                            ) : (
                              <Tv className="h-4 w-4" />
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-sm leading-tight truncate">
                          {getMediaTitle(item)}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1 flex-wrap">
                          {isMovie ? (
                            <Film className="h-3 w-3" aria-hidden />
                          ) : (
                            <Tv className="h-3 w-3" aria-hidden />
                          )}
                          <span>{isMovie ? "Movie" : "TV"}</span>
                          {year && (
                            <>
                              <span>·</span>
                              <span>{year}</span>
                            </>
                          )}
                          {!isMovie && seasonCount && (
                            <>
                              <span>·</span>
                              <span>
                                {seasonCount}{" "}
                                {seasonCount === 1 ? "season" : "seasons"}
                              </span>
                            </>
                          )}
                        </div>
                        {existing && (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 mt-1 rounded-full px-1.5 py-px text-[10px] font-medium leading-4",
                              statusColors[existing.status]
                            )}
                          >
                            <Check className="h-2.5 w-2.5" aria-hidden />
                            In list · {statusLabels[existing.status]}
                          </span>
                        )}
                      </div>

                      {isSelected &&
                        (existing ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="shrink-0"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleView(item, existing);
                            }}
                          >
                            View
                            <ArrowRight className="h-4 w-4" />
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            className="shrink-0"
                            disabled={addingId !== null}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAdd(item);
                            }}
                          >
                            {isAdding ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Plus className="h-4 w-4" />
                            )}
                            Add
                          </Button>
                        ))}
                    </div>
                  );
                })}
              {visibleCount < searchResults.length && (
                <div className="flex justify-center pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setVisibleCount((c) => c + 12)}
                  >
                    Show more
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
              {searchQuery.trim() ? "No results" : "Start typing to search"}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
