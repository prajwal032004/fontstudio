"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProjectMeta } from "@/types/font";
import { listProjects, storageEstimate } from "@/lib/storage/db";

export function useProjectList() {
  const [projects, setProjects] = useState<ProjectMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, est] = await Promise.all([listProjects(), storageEstimate()]);
      setProjects(list);
      setStorage(est);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setProjects([]);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([listProjects(), storageEstimate()])
      .then(([list, est]) => {
        if (!alive) return;
        setProjects(list);
        setStorage(est);
      })
      .catch((e: Error) => {
        if (!alive) return;
        setError(e.message);
        setProjects([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  return { projects, error, storage, refresh };
}
