import { useState, useRef, useEffect } from "react";
import {
  ArrowDown,
  ArrowLeft,
  Heart,
  MessageCircle,
  Link,
  Flag,
  Trash2,
  Send,
  CookingPot,
  ArrowRight,
  PenLine,
  MoreHorizontal,
  Sparkles,
} from "lucide-react";
import { Button, State, Notice, useResource } from "./ui";
import { request } from "./api";
import { isTestContent, listOf, postStatusLabel, userError } from "./data";
import { postDate } from "./postData";
import { PostMeta, PostMedia, PostBody, CommunityDialog, updatePostLike, authorTone } from "./PostParts";
import { CommunityRecipe } from "./CommunityRecipe";

const reportCategories = [
  ["spam", "Spam hoặc quảng cáo"],
  ["offensive", "Xúc phạm hoặc quấy rối"],
  ["inappropriate", "Nội dung không phù hợp"],
  ["nutrition_misinformation", "Thông tin dinh dưỡng sai lệch"],
  ["other", "Lý do khác"],
];

function ReportForm({ target, submit, busy }) {
  const [category, setCategory] = useState("spam");
  const [reason, setReason] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit({
          targetType: target.type,
          targetId: target.id,
          category,
          reason: reason.trim() || null,
        });
      }}
    >
      <p>Báo cáo sẽ được gửi riêng tới đội ngũ kiểm duyệt.</p>
      <label>
        Lý do báo cáo
        <select value={category} onChange={(e) => setCategory(e.target.value)} disabled={busy}>
          {reportCategories.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Thông tin thêm (không bắt buộc)
        <textarea rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} />
      </label>
      <Button disabled={busy}>{busy ? "Đang gửi…" : "Gửi báo cáo"}</Button>
    </form>
  );
}

export function PostDetail({ id, go, user, flash, video }) {
  const resource = useResource(
    async (signal) => {
      if (!/^[1-9]\d*$/.test(id || "")) throw new Error("Liên kết bài viết không hợp lệ.");
      try {
        const post = await request(`/community/posts/${id}`, undefined, undefined, signal);
        if (!post?.id || (!post.canEdit && isTestContent(post))) throw new Error("Bài viết này chưa sẵn sàng.");
        return post;
      } catch (error) {
        if (error.status === 404) throw new Error("Bài viết không còn hiển thị hoặc bạn chưa có quyền xem.");
        throw error;
      }
    },
    [id, user?.id],
  );

  const [changed, setChanged] = useState(null);
  const post = changed || resource.data;
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [commentPage, setCommentPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [showLink, setShowLink] = useState(false);
  const lock = useRef(false);
  const published = post?.status === "published";
  const ownPost = !!post?.canEdit;
  const hasReadyRecipe = post?.communityRecipe?.status === "ready";
  const totalComments = post?.commentCount ?? post?.comments?.length ?? 0;
  const shownComments = post?.comments || [];
  const hasMoreComments = published && totalComments > shownComments.length;

  useEffect(() => {
    setChanged(null);
    setCommentPage(1);
    setOpenMenuId(null);
  }, [id]);

  useEffect(() => {
    if (resource.data && ["#post-comments", "#post-recipe"].includes(window.location.hash))
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
    if (resource.data?.title) document.title = `${resource.data.title} · VeggieAI`;
  }, [resource.data]);

  const mutate = async (key, fn) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(userError(e));
    } finally {
      lock.current = false;
      setBusy("");
    }
  };

  const toggleLike = () => {
    if (!user) return go("login");
    mutate("vote", async () => {
      const { liked, ...count } = await updatePostLike(post, post.myVote !== 1);
      setChanged({ ...post, ...count, myVote: liked ? 1 : 0 });
    });
  };

  const loadMoreComments = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const nextPage = commentPage + 1;
      const res = await request(`/community/posts/${id}/comments?page=${nextPage}&pageSize=20`);
      const incoming = listOf(res);
      if (incoming.length) {
        const existingIds = new Set(shownComments.map((c) => c.id));
        const merged = [...shownComments, ...incoming.filter((c) => !existingIds.has(c.id))];
        setChanged({ ...post, comments: merged });
        setCommentPage(nextPage);
      }
    } catch (e) {
      setError(userError(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const addComment = (e) => {
    e.preventDefault();
    if (!comment.trim()) return;
    mutate("comment", async () => {
      const saved = await request(`/community/posts/${id}/comments`, { content: comment.trim() });
      if (!saved?.id) throw new Error("Chưa xác nhận được bình luận. Tải lại bài để kiểm tra trước khi gửi tiếp.");
      const comments = [...shownComments, saved];
      setChanged({ ...post, comments, commentCount: Math.max(totalComments + 1, comments.length) });
      setComment("");
      flash("Đã gửi bình luận.");
    });
  };

  const saveComment = (e) => {
    e.preventDefault();
    if (!editing?.content.trim()) return;
    mutate("edit-comment", async () => {
      const saved = await request(`/community/comments/${editing.id}`, { content: editing.content.trim() }, "PUT");
      if (saved?.id !== editing.id) throw new Error("Chưa xác nhận được thay đổi.");
      setChanged({ ...post, comments: shownComments.map((entry) => (entry.id === saved.id ? saved : entry)) });
      setEditing(null);
      flash("Đã sửa bình luận.");
    });
  };

  const link = `${window.location.origin}/post-detail?id=${id}`;
  const isLongPost = (post?.content || "").length > 600;
  const parent = video ? "videos" : "community";

  return (
    <div className="vp-post-reader vp-thread-shell">
      <a className="vp-back" href={`/${parent}`} onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        go(parent);
      }}>
        <ArrowLeft size={18} aria-hidden="true" />
        {video ? "Video cộng đồng" : "Cộng đồng"}
      </a>
      <State resource={resource} heading="h1">
        {post && (
          <>
            <article className="vp-post-article">
              <header className="vp-thread-post-head">
                <PostMeta post={post} />
                {!published && (
                  <span className="vp-post-status" data-status={post.status}>
                    {postStatusLabel(post)}
                  </span>
                )}
              </header>

              <h1
                className={
                  post.content?.trim().split("\n")[0]?.slice(0, 200) === post.title
                    ? "vp-thread-visually-hidden"
                    : "vp-thread-post-title"
                }
              >
                {post.title}
              </h1>

              {hasReadyRecipe && isLongPost && (
                <a
                  className="vp-jump-recipe"
                  href="#post-recipe"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById("post-recipe")?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  <span>
                    Xem nhanh công thức: <strong>{post.communityRecipe.title || post.title}</strong>
                  </span>
                  <ArrowDown size={15} aria-hidden="true" />
                </a>
              )}

              {!published && (
                <Notice>
                  {post.moderation?.decision === "rejected"
                    ? "Bài không được duyệt và chưa hiển thị công khai."
                    : post.moderation?.decision === "revision"
                      ? "Người duyệt đề nghị chỉnh sửa trước khi đăng."
                      : post.status === "pending"
                        ? "Bài đang chờ duyệt. Sau khi đăng, mọi người có thể thích và bình luận."
                        : "Bài hiện không hiển thị công khai."}
                  {post.moderation?.note && (
                    <>
                      {" "}
                      <strong>Ghi chú:</strong> {post.moderation.note}
                    </>
                  )}
                  {post.canEdit && " Bạn có thể sửa và gửi duyệt lại."}
                </Notice>
              )}

              <PostBody content={post.content} title={post.title} />
              <PostMedia key={post.mediaUrl} post={post} />

              {post.videoSummary && (
                <details className="vp-video-summary">
                  <summary>Tóm tắt video</summary>
                  <PostBody content={post.videoSummary} />
                </details>
              )}

              {post.recipeId && post.recipeTitle && (
                <a
                  className="vp-linked-recipe"
                  href={`/article-detail?id=r${post.recipeId}`}
                  onClick={(e) => {
                    e.preventDefault();
                    go("article-detail", `r${post.recipeId}`);
                  }}
                >
                  <CookingPot size={22} />
                  <span>
                    <small>Công thức kho VeggieAI</small>
                    <strong>{post.recipeTitle || "Xem công thức đính kèm"}</strong>
                  </span>
                  <ArrowRight size={18} />
                </a>
              )}

              <CommunityRecipe post={post} user={user} go={go} flash={flash} update={setChanged} />

              <div className="vp-post-interactions vp-social-reader-actions">
                {published && (
                  <button
                    type="button"
                    className={`vp-reader-action ${post.myVote === 1 ? "is-active" : ""}`}
                    disabled={!!busy}
                    aria-label={post.myVote === 1 ? "Bỏ thích" : "Thích"}
                    aria-pressed={post.myVote === 1}
                    onClick={toggleLike}
                  >
                    <Heart size={18} fill={post.myVote === 1 ? "currentColor" : "none"} />
                    <span>{post.likeCount ?? post.score ?? 0}</span>
                  </button>
                )}
                {published && (
                  <a
                    className="vp-reader-action"
                    href="#post-comments"
                    onClick={(e) => {
                      e.preventDefault();
                      document.getElementById("post-comment")?.focus();
                      document.getElementById("post-comments")?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    <MessageCircle size={17} aria-hidden="true" />
                    <span>{totalComments}</span>
                  </a>
                )}
                {published && (
                  <button
                    type="button"
                    className="vp-reader-action"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(link);
                        flash("Đã sao chép liên kết.");
                      } catch {
                        setShowLink(true);
                      }
                    }}
                  >
                    <Link size={16} />
                    <span>Chia sẻ</span>
                  </button>
                )}
                {post.canEdit && (
                  <button type="button" className="vp-reader-action" onClick={() => go("create-post", post.id)}>
                    <PenLine size={16} />
                    <span>Sửa</span>
                  </button>
                )}
                {post.canDelete && (
                  <button
                    type="button"
                    className="vp-reader-action is-danger"
                    disabled={!!busy}
                    onClick={() => {
                      setError("");
                      setDialog({ kind: "delete-post" });
                    }}
                  >
                    <Trash2 size={16} />
                    <span>Xóa</span>
                  </button>
                )}
                {published && !ownPost && (
                  <button
                    type="button"
                    className="vp-reader-action vp-reader-action-muted"
                    disabled={!!busy}
                    onClick={() => {
                      if (!user) return go("login");
                      setError("");
                      setDialog({ kind: "report", type: "post", id: post.id });
                    }}
                  >
                    <Flag size={15} />
                    <span>Báo cáo</span>
                  </button>
                )}
              </div>

              {showLink && (
                <label className="vp-share-fallback">
                  Liên kết bài viết
                  <input readOnly value={link} onFocus={(e) => e.target.select()} />
                </label>
              )}
            </article>

            {error && !dialog && <Notice error>{error}</Notice>}

            {published && (
              <section id="post-comments" className="vp-post-comments" aria-labelledby="post-comments-title">
                <h2 id="post-comments-title">
                  Bình luận <span>{totalComments}</span>
                </h2>
                {user ? (
                  <form className="vp-comment-compose" onSubmit={addComment}>
                    <label htmlFor="post-comment">Chia sẻ suy nghĩ của bạn</label>
                    <textarea
                      id="post-comment"
                      placeholder="Thêm nhận xét, mẹo nấu hoặc câu hỏi cho tác giả…"
                      rows={3}
                      maxLength={2000}
                      required
                      value={comment}
                      disabled={busy === "comment"}
                      onChange={(e) => setComment(e.target.value)}
                    />
                    <div>
                      <small>{comment.length}/2000</small>
                      <Button disabled={!!busy || !comment.trim()}>
                        <Send size={15} />
                        {busy === "comment" ? "Đang gửi…" : "Gửi bình luận"}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="vp-comment-login">
                    <p>Tham gia cuộc trò chuyện cùng mọi người.</p>
                    <Button secondary onClick={() => go("login")}>
                      Đăng nhập để bình luận
                    </Button>
                  </div>
                )}

                <div className="vp-comment-list">
                  {shownComments.length ? (
                    shownComments.map((entry) => {
                      const own = !!entry.canEdit;
                      const isAuthor =
                        (post.authorId && entry.authorId && post.authorId === entry.authorId) ||
                        (post.authorName && entry.authorName && post.authorName === entry.authorName);
                      const commenter = entry.authorName || "Thành viên";
                      const menuOpen = openMenuId === entry.id;
                      return (
                        <article key={entry.id} className="vp-comment">
                          <span className="vp-author-initial vp-comment-avatar" data-tone={authorTone(commenter)} aria-hidden="true">
                            {commenter.trim().slice(0, 1).toUpperCase()}
                          </span>
                          <div className="vp-comment-main">
                            <div className="vp-comment-heading">
                              <div className="vp-comment-author">
                                <strong>{commenter}</strong>
                                {isAuthor && <span className="vp-comment-tag is-author">Tác giả</span>}
                                {own && !isAuthor && <span className="vp-comment-tag">Bạn</span>}
                                <time dateTime={entry.createdAt}>{postDate(entry.createdAt)}</time>
                              </div>
                              {user && editing?.id !== entry.id && (
                                <div className="vp-comment-menu-wrap">
                                  <button
                                    type="button"
                                    className="vp-comment-more"
                                    aria-label={`Tùy chọn bình luận của ${commenter}`}
                                    aria-expanded={menuOpen}
                                    onClick={() => setOpenMenuId(menuOpen ? null : entry.id)}
                                  >
                                    <MoreHorizontal size={16} />
                                  </button>
                                  {menuOpen && (
                                    <div className="vp-comment-dropdown" role="menu">
                                      {own && published && (
                                        <button
                                          type="button"
                                          role="menuitem"
                                          disabled={!!busy}
                                          onClick={() => {
                                            setOpenMenuId(null);
                                            setError("");
                                            setEditing({ id: entry.id, content: entry.content });
                                          }}
                                        >
                                          <PenLine size={14} /> Sửa bình luận
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className={own ? "is-danger" : undefined}
                                        disabled={!!busy}
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          setError("");
                                          setDialog(
                                            own
                                              ? { kind: "delete", entry }
                                              : { kind: "report", type: "comment", id: entry.id },
                                          );
                                        }}
                                      >
                                        {own ? <Trash2 size={14} /> : <Flag size={14} />}
                                        {own ? "Xóa bình luận" : "Báo cáo vi phạm"}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            {editing?.id === entry.id ? (
                              <form className="vp-comment-compose" onSubmit={saveComment}>
                                <textarea
                                  aria-label="Sửa nội dung bình luận"
                                  rows={3}
                                  maxLength={2000}
                                  disabled={!!busy}
                                  value={editing.content}
                                  onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                                />
                                <div>
                                  <Button type="button" secondary disabled={!!busy} onClick={() => setEditing(null)}>
                                    Hủy
                                  </Button>
                                  <Button disabled={!!busy || !editing.content.trim()}>Lưu bình luận</Button>
                                </div>
                              </form>
                            ) : (
                              <p>{entry.content}</p>
                            )}
                          </div>
                        </article>
                      );
                    })
                  ) : (
                    <p className="vp-no-comments">
                      Chưa có bình luận.{published ? " Bạn có thể mở đầu cuộc trò chuyện." : ""}
                    </p>
                  )}
                </div>

                {hasMoreComments && (
                  <div className="vp-comments-more">
                    <Button secondary disabled={loadingMore} onClick={loadMoreComments}>
                      {loadingMore ? "Đang tải thêm…" : `Xem thêm bình luận (${totalComments - shownComments.length})`}
                    </Button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </State>

      {dialog && (
        <CommunityDialog
          title={
            dialog.kind === "report"
              ? "Báo cáo nội dung"
              : dialog.kind === "delete-post"
                ? "Xóa bài viết?"
                : "Xóa bình luận?"
          }
          busy={!!busy}
          close={() => {
            setDialog(null);
            setError("");
          }}
        >
          {error && <Notice error>{error}</Notice>}
          {dialog.kind === "report" ? (
            <ReportForm
              target={dialog}
              busy={!!busy}
              submit={(body) =>
                mutate("report", async () => {
                  const saved = await request("/community/reports", body);
                  if (!saved?.id) throw new Error("Chưa xác nhận được báo cáo. Vui lòng kiểm tra lại sau.");
                  setDialog(null);
                  flash("Đã gửi báo cáo tới đội ngũ kiểm duyệt.");
                })
              }
            />
          ) : (
            <>
              <p>
                {dialog.kind === "delete-post"
                  ? "Bài viết sẽ được gỡ khỏi cộng đồng."
                  : "Bình luận sẽ được gỡ khỏi cuộc trò chuyện."}
              </p>
              <div className="vp-actions">
                <Button secondary disabled={!!busy} onClick={() => setDialog(null)}>
                  Hủy
                </Button>
                <Button
                  disabled={!!busy}
                  onClick={() =>
                    mutate("delete", async () => {
                      const deletingPost = dialog.kind === "delete-post";
                      const removed = await request(
                        deletingPost ? `/community/posts/${post.id}` : `/community/comments/${dialog.entry.id}`,
                        undefined,
                        "DELETE",
                      );
                      if (removed !== true) throw new Error("Chưa xác nhận được nội dung đã xóa. Tải lại trang để kiểm tra.");
                      if (deletingPost) {
                        flash("Đã xóa bài viết.");
                        go("user-posts");
                        return;
                      }
                      const comments = shownComments.filter((entry) => entry.id !== dialog.entry.id);
                      setChanged({ ...post, comments, commentCount: Math.max(0, totalComments - 1) });
                      setDialog(null);
                      flash("Đã xóa bình luận.");
                    })
                  }
                >
                  {busy ? "Đang xóa…" : dialog.kind === "delete-post" ? "Xóa bài" : "Xóa bình luận"}
                </Button>
              </div>
            </>
          )}
        </CommunityDialog>
      )}
    </div>
  );
}
