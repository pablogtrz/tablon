package store

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/pablogtrz/tablon/internal/domain"
)

func newBlockingProject(t *testing.T, st *Store, now time.Time) domain.Project {
	t.Helper()
	p := domain.Project{
		ID:           "blocking-project",
		Identifier:   "BLK",
		Name:         "Blocking",
		Status:       domain.ProjectActive,
		LogoGradient: 0,
		CreatedAt:    now,
		UpdatedAt:    now,
	}
	if err := st.CreateProject(context.Background(), p); err != nil {
		t.Fatalf("create project: %v", err)
	}
	return p
}

func createBlockingIssue(
	t *testing.T, st *Store, projectID, id, title string, blockedBy []domain.IssueRef, now time.Time,
) domain.Issue {
	t.Helper()
	i, err := st.CreateIssue(context.Background(), domain.Issue{
		ID:        id,
		ProjectID: projectID,
		Title:     title,
		Status:    domain.IssueTodo,
		Priority:  domain.PriorityNone,
		BlockedBy: blockedBy,
		CreatedAt: now,
		UpdatedAt: now,
	})
	if err != nil {
		t.Fatalf("create issue %s: %v", id, err)
	}
	return i
}

func refFor(i domain.Issue) domain.IssueRef {
	return domain.IssueRef{ID: i.ID, Identifier: i.Identifier, Title: i.Title, Status: i.Status}
}

func assertEmptyBlockedByJSON(t *testing.T, i domain.Issue) {
	t.Helper()
	if i.BlockedBy == nil {
		t.Fatalf("issue %s blocked_by is nil", i.Identifier)
	}
	if len(i.BlockedBy) != 0 {
		t.Fatalf("issue %s blocked_by = %+v, want empty", i.Identifier, i.BlockedBy)
	}
	raw, err := json.Marshal(i)
	if err != nil {
		t.Fatalf("marshal issue: %v", err)
	}
	if !strings.Contains(string(raw), `"blocked_by":[]`) {
		t.Fatalf("issue %s JSON = %s, want blocked_by []", i.Identifier, raw)
	}
}

func TestIssueBlocksMigrationHydrationAndSorting(t *testing.T) {
	st, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	ctx := context.Background()
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)

	var tableCount int
	if err := st.db.QueryRow(
		`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'issue_blocks'`,
	).Scan(&tableCount); err != nil {
		t.Fatalf("check issue_blocks table: %v", err)
	}
	if tableCount != 1 {
		t.Fatalf("issue_blocks table count = %d, want 1", tableCount)
	}

	project := newBlockingProject(t, st, now)
	blockerA := createBlockingIssue(t, st, project.ID, "blocker-a", "Blocker A", nil, now)
	blockerB := createBlockingIssue(t, st, project.ID, "blocker-b", "Blocker B", nil, now)
	blocked := createBlockingIssue(
		t, st, project.ID, "blocked", "Blocked",
		[]domain.IssueRef{refFor(blockerB), refFor(blockerA)}, now,
	)
	_ = blocked

	got, err := st.GetIssue(ctx, "BLK-3")
	if err != nil {
		t.Fatalf("get blocked issue: %v", err)
	}
	if len(got.BlockedBy) != 2 {
		t.Fatalf("blocked_by = %+v, want 2 refs", got.BlockedBy)
	}
	if got.BlockedBy[0].Identifier != "BLK-1" || got.BlockedBy[1].Identifier != "BLK-2" {
		t.Fatalf("blocked_by order = %+v", got.BlockedBy)
	}
	if got.BlockedBy[0].ID != blockerA.ID || got.BlockedBy[0].Title != "Blocker A" ||
		got.BlockedBy[0].Status != domain.IssueTodo {
		t.Fatalf("blocked_by ref = %+v", got.BlockedBy[0])
	}

	empty, err := st.GetIssue(ctx, "BLK-1")
	if err != nil {
		t.Fatalf("get unblocked issue: %v", err)
	}
	assertEmptyBlockedByJSON(t, empty)

	page, err := st.ListIssues(ctx, project.ID, domain.IssueQuery{})
	if err != nil {
		t.Fatalf("list issues: %v", err)
	}
	if len(page.Items) != 3 {
		t.Fatalf("issues = %d, want 3", len(page.Items))
	}
	for _, item := range page.Items {
		switch item.ID {
		case "blocked":
			if len(item.BlockedBy) != 2 || item.BlockedBy[0].Identifier != "BLK-1" ||
				item.BlockedBy[1].Identifier != "BLK-2" {
				t.Fatalf("listed blocked_by = %+v", item.BlockedBy)
			}
		default:
			assertEmptyBlockedByJSON(t, item)
		}
	}
}

func TestUpdateIssueWithBlockedByReplaceClearAndCascade(t *testing.T) {
	st, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	ctx := context.Background()
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	project := newBlockingProject(t, st, now)

	a := createBlockingIssue(t, st, project.ID, "issue-a", "A", nil, now)
	b := createBlockingIssue(t, st, project.ID, "issue-b", "B", nil, now)
	c := createBlockingIssue(t, st, project.ID, "issue-c", "C", nil, now)

	a.UpdatedAt = now.Add(time.Minute)
	if err := st.UpdateIssueWithBlockedBy(ctx, a, []string{c.ID, b.ID}, a.UpdatedAt); err != nil {
		t.Fatalf("set blockers: %v", err)
	}
	got, err := st.GetIssue(ctx, a.ID)
	if err != nil {
		t.Fatalf("get a: %v", err)
	}
	if len(got.BlockedBy) != 2 || got.BlockedBy[0].Identifier != "BLK-2" ||
		got.BlockedBy[1].Identifier != "BLK-3" {
		t.Fatalf("set blockers = %+v", got.BlockedBy)
	}

	a.UpdatedAt = now.Add(2 * time.Minute)
	if err := st.UpdateIssueWithBlockedBy(ctx, a, []string{c.ID}, a.UpdatedAt); err != nil {
		t.Fatalf("replace blockers: %v", err)
	}
	got, err = st.GetIssue(ctx, a.ID)
	if err != nil {
		t.Fatalf("get replaced a: %v", err)
	}
	if len(got.BlockedBy) != 1 || got.BlockedBy[0].ID != c.ID {
		t.Fatalf("replaced blockers = %+v", got.BlockedBy)
	}

	a.UpdatedAt = now.Add(3 * time.Minute)
	if err := st.UpdateIssueWithBlockedBy(ctx, a, []string{}, a.UpdatedAt); err != nil {
		t.Fatalf("clear blockers: %v", err)
	}
	got, err = st.GetIssue(ctx, a.ID)
	if err != nil {
		t.Fatalf("get cleared a: %v", err)
	}
	assertEmptyBlockedByJSON(t, got)

	if err := st.UpdateIssueWithBlockedBy(ctx, a, []string{b.ID}, now.Add(4*time.Minute)); err != nil {
		t.Fatalf("set blocker before cascade: %v", err)
	}
	if err := st.DeleteIssue(ctx, b.ID); err != nil {
		t.Fatalf("delete blocker: %v", err)
	}
	got, err = st.GetIssue(ctx, a.ID)
	if err != nil {
		t.Fatalf("get a after blocker delete: %v", err)
	}
	assertEmptyBlockedByJSON(t, got)

	if err := st.UpdateIssueWithBlockedBy(ctx, c, []string{a.ID}, now.Add(5*time.Minute)); err != nil {
		t.Fatalf("set a as blocker of c: %v", err)
	}
	if err := st.DeleteIssue(ctx, a.ID); err != nil {
		t.Fatalf("delete blocked issue: %v", err)
	}
	got, err = st.GetIssue(ctx, c.ID)
	if err != nil {
		t.Fatalf("get c after blocked delete: %v", err)
	}
	assertEmptyBlockedByJSON(t, got)

	d := createBlockingIssue(t, st, project.ID, "issue-d", "D", nil, now)
	if err := st.UpdateIssueWithBlockedBy(ctx, c, []string{d.ID}, now.Add(6*time.Minute)); err != nil {
		t.Fatalf("set blocker before project delete: %v", err)
	}
	if err := st.DeleteProject(ctx, project.ID); err != nil {
		t.Fatalf("delete project: %v", err)
	}
	var edges int
	if err := st.db.QueryRow(`SELECT COUNT(*) FROM issue_blocks`).Scan(&edges); err != nil {
		t.Fatalf("count edges: %v", err)
	}
	if edges != 0 {
		t.Fatalf("issue_blocks = %d, want cascade delete", edges)
	}
}

func TestUpdateIssueWithBlockedByRejectsCyclesAndRollsBack(t *testing.T) {
	st, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	ctx := context.Background()
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	project := newBlockingProject(t, st, now)

	a := createBlockingIssue(t, st, project.ID, "issue-a", "A", nil, now)
	b := createBlockingIssue(t, st, project.ID, "issue-b", "B", nil, now)
	c := createBlockingIssue(t, st, project.ID, "issue-c", "C", nil, now)

	if err := st.UpdateIssueWithBlockedBy(ctx, a, []string{b.ID}, now.Add(time.Minute)); err != nil {
		t.Fatalf("a blocked by b: %v", err)
	}

	direct := b
	direct.Title = "changed"
	direct.Description = "changed"
	direct.UpdatedAt = now.Add(2 * time.Minute)
	err = st.UpdateIssueWithBlockedBy(ctx, direct, []string{a.ID}, direct.UpdatedAt)
	if err == nil {
		t.Fatal("direct cycle accepted")
	}
	ve, ok := domain.AsValidation(err)
	if !ok || ve.Field != "blocked_by" || !strings.Contains(ve.Message, "cycle") {
		t.Fatalf("direct cycle error = %v", err)
	}
	gotB, err := st.GetIssue(ctx, b.ID)
	if err != nil {
		t.Fatalf("get b: %v", err)
	}
	if gotB.Title != "B" || gotB.Description != "" || !gotB.UpdatedAt.Equal(b.UpdatedAt) {
		t.Fatalf("b was partially updated: %+v", gotB)
	}
	assertEmptyBlockedByJSON(t, gotB)
	gotA, err := st.GetIssue(ctx, a.ID)
	if err != nil {
		t.Fatalf("get a: %v", err)
	}
	if len(gotA.BlockedBy) != 1 || gotA.BlockedBy[0].ID != b.ID {
		t.Fatalf("a blockers changed after failed cycle: %+v", gotA.BlockedBy)
	}

	if err := st.UpdateIssueWithBlockedBy(ctx, b, []string{c.ID}, now.Add(3*time.Minute)); err != nil {
		t.Fatalf("b blocked by c: %v", err)
	}
	transitive := c
	transitive.Title = "changed"
	transitive.UpdatedAt = now.Add(4 * time.Minute)
	err = st.UpdateIssueWithBlockedBy(ctx, transitive, []string{a.ID}, transitive.UpdatedAt)
	if err == nil {
		t.Fatal("transitive cycle accepted")
	}
	ve, ok = domain.AsValidation(err)
	if !ok || ve.Field != "blocked_by" || !strings.Contains(ve.Message, "cycle") {
		t.Fatalf("transitive cycle error = %v", err)
	}
	gotC, err := st.GetIssue(ctx, c.ID)
	if err != nil {
		t.Fatalf("get c: %v", err)
	}
	if gotC.Title != "C" || !gotC.UpdatedAt.Equal(c.UpdatedAt) {
		t.Fatalf("c was partially updated: %+v", gotC)
	}
	assertEmptyBlockedByJSON(t, gotC)

	missing := a
	missing.Title = "changed"
	missing.UpdatedAt = now.Add(5 * time.Minute)
	if err := st.UpdateIssueWithBlockedBy(ctx, missing, []string{"missing-issue"}, missing.UpdatedAt); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("missing blocker error = %v, want ErrNotFound", err)
	}
	gotA, err = st.GetIssue(ctx, a.ID)
	if err != nil {
		t.Fatalf("get a after missing blocker: %v", err)
	}
	if gotA.Title != "A" || len(gotA.BlockedBy) != 1 || gotA.BlockedBy[0].ID != b.ID {
		t.Fatalf("a changed after missing blocker failure: %+v", gotA)
	}

	gotA.Title = "A2"
	gotA.UpdatedAt = now.Add(6 * time.Minute)
	if err := st.UpdateIssue(ctx, gotA); err != nil {
		t.Fatalf("plain update: %v", err)
	}
	gotA, err = st.GetIssue(ctx, a.ID)
	if err != nil {
		t.Fatalf("get a after plain update: %v", err)
	}
	if gotA.Title != "A2" || len(gotA.BlockedBy) != 1 || gotA.BlockedBy[0].ID != b.ID {
		t.Fatalf("plain update did not preserve blockers: %+v", gotA)
	}
}
