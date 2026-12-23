import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChefHat,
  Clock3,
  CookingPot,
  Eye,
  FileText,
  Image,
  Link2,
  PenLine,
  Search,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import { Button, Dialog, Notice, State, useResource } from "./ui";
import { request } from "./api";
import { amount, categoryLabel, listOf, postStatusLabel, userError } from "./data";
import { postMedia, recipeNumber, validatePost } from "./postData";
import { PostBody, PostMedia, PostMeta } from "./PostParts";

const accept = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime";
const empty = { title: "", content: "", recipeId: "", mediaUrl: "", postType: "blog" };

const RECIPE_TEMPLATE = `## Nguyên liệu
- 200g đậu hũ trắng
- 100g nấm hương tươi
- Gia vị: nước tương, tiêu, hành lá

## Cách làm
1. Sơ chế nguyên liệu, cắt miếng vừa ăn.
2. Áp chảo hoặc xào lửa vừa 8–10 phút cho thấm vị.
3. Trình bày ra đĩa, rắc thêm hành ngò và thưởng thức nóng.`;

export function EditPost({ id, go, user }) {
  const resource = useResource(
    (signal) => request(`/community/posts/${id}`, undefined, undefined, signal),
    [id],
  );
  return <State resource={resource} heading="h1">
    {resource.data?.canEdit
      ? <CreatePost go={go} user={user} editPost={resource.data} />
      : <section className="vp-empty">
          <h1>Bạn không thể sửa bài viết này</h1>
          <Button secondary onClick={() => go("community")}>Về cộng đồng</Button>
        </section>}
  </State>;
}

export function CreatePost({ go, user, video = false, editPost = null, close, tool = "text" }) {
  const key = `veggie:community-draft:v1:${user.id ?? user.email}`;
  const [draft, setDraft] = useState(() => {
    if (editPost) {
      const firstLine = editPost.content?.trim().split("\n")[0]?.slice(0, 200);
      const explicitTitle = editPost.title && editPost.title !== firstLine ? editPost.title : "";
      return {
        ...empty,
        title: explicitTitle,
        content: editPost.content || "",
        recipeId: String(editPost.recipeId ?? ""),
        mediaUrl: editPost.mediaUrl || "",
        postType: editPost.postType,
      };
    }
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (saved && typeof saved.content === "string")
        return { ...empty, ...saved, content: saved.content.slice(0, 20000) };
    } catch { /* Storage may be disabled. */ }
    return { ...empty, postType: video ? "video" : "blog" };
  });

  const [mode, setMode] = useState(() =>
    video || editPost?.postType === "video"
      ? "video"
      : tool === "write-recipe" || (!editPost && (draft.mode === "recipe" || (!draft.mode && Boolean(draft.title))))
        ? "recipe"
        : "quick",
  );
  const [previewMode, setPreviewMode] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const [preview, setPreview] = useState(null);
  const [showRecipes, setShowRecipes] = useState(tool === "recipe" || Boolean(draft.recipeId));
  const [recipeSearch, setRecipeSearch] = useState("");
  const [showLink, setShowLink] = useState(video || mode === "video" || Boolean(draft.mediaUrl));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [stage, setStage] = useState("");
  const fileInput = useRef(null);
  const mediaAction = useRef(null);
  const upload = useRef(null);
  const lock = useRef(false);

  const submittingRecipe = !editPost && mode === "recipe";
  const catalog = useResource(signal => submittingRecipe ? Promise.all(
    ["/categories?type=recipe", "/ingredients"].map(url => request(url, undefined, undefined, signal))
  ) : [], [submittingRecipe]);
  const categories = listOf(catalog.data?.[0] || []).filter(c => !c.type || c.type === "recipe");
  const ingredients = listOf(catalog.data?.[1] || []);
  const rows = draft.ingredients || [{ ingredientId: "", quantityG: "" }];
  function changeRow(index, values) {
    update({ ingredients: rows.map((row, i) => i === index ? { ...row, ...values } : row) });
  }
  const recipes = useResource(
    (signal) => showRecipes ? request("/Recipes", undefined, undefined, signal) : [],
    [showRecipes],
  );
  const fold = (value) => value.toLocaleLowerCase("vi-VN").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").trim();
  const search = fold(recipeSearch);
  const publishedRecipes = listOf(recipes.data).filter((r) => r.status === "published" && recipeNumber(r.id));
  const selectedRecipe = publishedRecipes.find((r) => recipeNumber(r.id) === recipeNumber(draft.recipeId));
  const choices = publishedRecipes
    .filter((recipe) => !search || fold(recipe.title).includes(search) || fold(recipe.category || "").includes(search))
    .slice(0, 8);

  useEffect(() => {
    if (editPost || result) return;
    try { sessionStorage.setItem(key, JSON.stringify(draft)); } catch { /* Optional draft persistence. */ }
  }, [draft, key, editPost, result]);

  useEffect(() => {
    if (!attachment) { setPreview(null); return; }
    const url = URL.createObjectURL(attachment);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [attachment]);

  useEffect(() => {
    if (tool === "file") mediaAction.current?.focus();
  }, [tool]);

  function update(values) {
    setError("");
    setDraft((previous) => ({ ...previous, ...values }));
  }

  function switchMode(next) {
    setMode(next);
    update({ mode: next });
    if (next === "video") {
      setShowLink(true);
      update({ postType: "video" });
    } else if (draft.postType === "video" && !draft.mediaUrl && !attachment) {
      update({ postType: "blog" });
    }
  }

  function insertRecipeTemplate() {
    setMode("recipe");
    const current = draft.content.trim();
    update({
      content: current ? `${current}\n\n${RECIPE_TEMPLATE}` : RECIPE_TEMPLATE,
    });
  }

  function selectFile(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    const isVideo = file.type.startsWith("video/");
    if (!accept.split(",").includes(file.type) || !file.size || file.size > (isVideo ? 50 : 8) * 1024 ** 2) {
      setError("Chọn ảnh JPG, PNG, WebP, GIF tối đa 8 MB hoặc video MP4, WebM, MOV tối đa 50 MB.");
      return;
    }
    upload.current = null;
    setAttachment(file);
    update({ mediaUrl: "", postType: isVideo ? "video" : "blog" });
    setShowLink(false);
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    const content = draft.content.trim();
    const explicitTitle = draft.title.trim();
    const validation = validatePost(draft, attachment);
    if (validation) {
      setError(validation);
      return;
    }
    if (submittingRecipe) {
      if (!explicitTitle || !content || content === RECIPE_TEMPLATE.trim()) return setError("Nhập tên món và cách làm của bạn.");
      if (attachment?.type.startsWith("video/") || (draft.mediaUrl && draft.postType === "video") || ["video", "youtube"].includes(postMedia(draft.mediaUrl)?.kind))
        return setError("Hãy chọn ảnh món ăn. Bạn có thể chia sẻ video trong bài viết riêng.");
      if (!categories.some(c => c.id === Number(draft.categoryId)) || !rows.length ||
        rows.some(row => !ingredients.some(item => item.id === Number(row.ingredientId)) || !(Number(row.quantityG) > 0)))
        return setError("Chọn danh mục, nguyên liệu và nhập khối lượng bằng gam.");
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      let mediaUrl = draft.mediaUrl.trim() || null;
      const linkedMedia = postMedia(mediaUrl);
      let postType = mediaUrl && (draft.postType === "video" || ["video", "youtube"].includes(linkedMedia?.kind)) ? "video" : "blog";
      if (attachment) {
        if (upload.current?.file !== attachment) {
          setStage("Đang tải tệp…");
          const form = new FormData();
          form.append("File", attachment);
          form.append("Purpose", "post");
          const media = await request("/uploads", form);
          if (!media?.url || !["image", "video"].includes(media.kind))
            throw new Error("Máy chủ chưa trả về tệp đính kèm hợp lệ.");
          upload.current = { file: attachment, media };
        }
        mediaUrl = upload.current.media.url;
        postType = upload.current.media.kind === "video" ? "video" : "blog";
      }
      setStage("Đang gửi duyệt…");
      const fallbackTitle =
        content.split("\n")[0].replace(/^#+\s*/, "").slice(0, 200) ||
        (postType === "video" ? "Video chia sẻ" : "Ảnh chia sẻ");
      let response;
      if (submittingRecipe) {
        response = await request("/recipes", {
          title: explicitTitle || fallbackTitle,
          instructions: content,
          imageUrl: mediaUrl || null,
          servings: 1,
          categoryId: Number(draft.categoryId),
          status: "pending_verification",
          ingredients: rows.map(row => ({ ingredientId: Number(row.ingredientId), quantityG: Number(row.quantityG) })),
        }, "POST");
      } else {
        response = await request(editPost ? `/community/posts/${editPost.id}` : "/community/posts", {
          postType,
          content: content || null,
          mediaUrl,
          title: explicitTitle || (editPost && editPost.content?.trim().split("\n")[0]?.slice(0, 200) !== editPost.title ? editPost.title : fallbackTitle),
          recipeId: recipeNumber(draft.recipeId),
        }, editPost ? "PUT" : "POST");
      }
      if (!response?.id) throw new Error(submittingRecipe ? "Chưa xác nhận được trạng thái công thức." : "Kiểm tra Bài của tôi trước khi gửi lại.");
      setResult(response);
      try { if (!editPost) sessionStorage.removeItem(key); } catch { /* Optional draft persistence. */ }
    } catch (cause) {
      setError(userError(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const title = editPost ? "Sửa bài viết" : "Tạo bài viết";
  if (result) {
    if (submittingRecipe) {
      const done = <div className="vp-social-confirmation" role="status">
        <Clock3 size={26} /><h2>Đã gửi công thức</h2>
        <p>“{result.title || draft.title}” đang chờ duyệt. Sau khi được duyệt, món sẽ xuất hiện trong kho công thức.</p>
        <Button onClick={() => { close?.(true); go("recipes"); }}>Xem kho công thức</Button>
      </div>;
      return close ? <Dialog title="Công thức" close={() => close(true)}>{done}</Dialog> : done;
    }
    const published = result.status === "published";
    const StatusIcon = published ? CheckCircle2 : Clock3;
    const confirmation = <div className="vp-social-confirmation" role="status">
      <span><StatusIcon size={26} aria-hidden="true" /></span>
      <h2>{postStatusLabel(result)}</h2>
      <p>{published ? "Bài đã xuất hiện trên bảng tin." : "Bạn có thể theo dõi trạng thái trong Bài của tôi. Bài sẽ lên bảng tin sau khi được duyệt."}</p>
      {upload.current?.media.durable === false && <Notice>Tệp chỉ được lưu tạm thời. Hãy giữ lại bản gốc trên thiết bị.</Notice>}
      <div className="vp-actions">
        <Button onClick={() => { close?.(true); go("user-posts"); }}>Bài của tôi</Button>
        {mode === "recipe" ? (
          <Button secondary onClick={() => { close?.(true); go("recipes"); }}>Xem kho công thức</Button>
        ) : (
          <Button secondary onClick={() => { close?.(true); go("post-detail", result.id); }}>Xem bài</Button>
        )}
      </div>
    </div>;
    return close ? <Dialog className="vp-community-dialog vp-social-dialog" title="Đã gửi bài" close={() => close(true)}>{confirmation}</Dialog>
      : <div className="vp-thread-shell vp-social-composer-card">{confirmation}</div>;
  }

  const form = <form className="vp-thread-compose" onSubmit={submit}>
      <div className="vp-social-compose-author">
        <PostMeta post={{ authorName: user.displayName || user.name }} />
        <small><Clock3 size={14} aria-hidden="true" /> Hiển thị sau khi duyệt</small>
      </div>

      <div className="vp-compose-modes" role="tablist" aria-label="Loại bài viết">
        {[
          ["quick", "Chia sẻ", PenLine],
          ["recipe", "Viết công thức", ChefHat],
          ["video", "Video", Video],
        ].map(([keyMode, label, Icon]) => (
          <button
            key={keyMode}
            type="button"
            role="tab"
            aria-selected={mode === keyMode}
            disabled={busy}
            onClick={() => switchMode(keyMode)}
          >
            <Icon size={15} aria-hidden="true" /> {label}
          </button>
        ))}
        {draft.content.trim().length > 0 && (
          <button
            type="button"
            className={`vp-compose-preview-toggle ${previewMode ? "is-on" : ""}`}
            onClick={() => setPreviewMode((v) => !v)}
          >
            {previewMode ? <PenLine size={14} /> : <Eye size={14} />}
            {previewMode ? "Soạn tiếp" : "Xem trước"}
          </button>
        )}
      </div>

      {submittingRecipe && <fieldset className="vp-recipe-inputs" disabled={busy}>
        <legend>Danh mục và nguyên liệu</legend>
        {catalog.loading ? <span>Đang tải danh mục…</span> : catalog.error || !categories.length || !ingredients.length ?
          <Notice>Chưa tải được danh mục hoặc nguyên liệu. Hãy mở lại mục Viết công thức.</Notice> : <>
          <select required aria-label="Danh mục món" value={draft.categoryId || ""} onChange={e => update({ categoryId: e.target.value })}>
            <option value="">Chọn danh mục</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {rows.map((row, i) => <div key={i}>
            <select required aria-label={'Nguyên liệu ' + (i+1)} value={row.ingredientId} onChange={e => changeRow(i, {ingredientId:e.target.value})}>
              <option value="">Chọn nguyên liệu</option>
              {ingredients.map(item => <option key={item.id} value={item.id}
                disabled={rows.some((other,j) => i !== j && Number(other.ingredientId) === item.id)}>{item.name}</option>)}
            </select>
            <input aria-label={'Khối lượng (g) ' + (i+1)} type="number" inputMode="decimal" min="0.01" step="0.01" required placeholder="Gam"
              value={row.quantityG} onChange={e => changeRow(i, {quantityG:e.target.value})}/>
            {rows.length > 1 && <button type="button" aria-label={'Xóa nguyên liệu ' + (i+1)}
              onClick={() => update({ingredients:rows.filter((_,j) => j !== i)})}>×</button>}
          </div>)}
          <button type="button" className="vp-text-button" onClick={() => update({ingredients:[...rows,{ingredientId:"",quantityG:""}]})}>+ Thêm nguyên liệu</button>
        </>}
      </fieldset>}
      {mode === "recipe" && !submittingRecipe && (
        <div className="vp-compose-recipe-guide">
          <div>
            <Sparkles size={15} aria-hidden="true" />
            <span>Ghi rõ mục <strong>Nguyên liệu</strong> và <strong>Cách làm</strong> — Veggie sẽ tự tách thành thẻ công thức để mọi người lưu và nấu theo.</span>
          </div>
          <button type="button" className="vp-text-button" disabled={busy} onClick={insertRecipeTemplate}>
            <FileText size={14} aria-hidden="true" /> Chèn khung mẫu
          </button>
        </div>
      )}

      {(mode === "recipe" || Boolean(draft.title)) && (
        <input
          type="text"
          className="vp-compose-title-input"
          aria-label="Tiêu đề bài viết hoặc tên món"
          placeholder={mode === "recipe" ? "Tên món của bạn" : "Tiêu đề (không bắt buộc)"}
          maxLength={200}
          value={draft.title}
          disabled={busy}
          onChange={(event) => update({ title: event.target.value })}
        />
      )}

      {previewMode ? (
        <div className="vp-compose-preview-box">
          {draft.title.trim() && <h3>{draft.title.trim()}</h3>}
          <PostBody content={draft.content} />
        </div>
      ) : (
        <textarea
          aria-label="Nội dung bài viết"
          autoFocus={tool === "text"}
          rows={mode === "recipe" ? 8 : 5}
          maxLength={20000}
          placeholder={
            mode === "recipe"
              ? "Mô tả từng bước chế biến…"
              : mode === "video"
                ? "Giới thiệu ngắn về video nấu chay của bạn…"
                : "Bạn muốn chia sẻ gì?"
          }
          value={draft.content}
          disabled={busy}
          onChange={(event) => update({ content: event.target.value })}
        />
      )}

      {attachment && preview && <div className="vp-thread-attachment">
        {attachment.type.startsWith("video/")
          ? <video controls preload="metadata" src={preview} />
          : <img src={preview} alt="Xem trước ảnh đính kèm" />}
        <button type="button" className="vp-icon" aria-label="Bỏ tệp đính kèm" disabled={busy}
          onClick={() => { setAttachment(null); upload.current = null; }}><X size={19} /></button>
      </div>}

      {!attachment && draft.mediaUrl && <div className="vp-thread-attachment">
        <PostMedia key={draft.mediaUrl} post={draft} />
        <button type="button" className="vp-icon" aria-label="Bỏ liên kết đính kèm" disabled={busy}
          onClick={() => update({ mediaUrl: "", postType: "blog" })}><X size={19} /></button>
      </div>}

      {showLink && !attachment && <div className="vp-thread-link">
        <input type="text" inputMode="url" placeholder={submittingRecipe ? "Dán liên kết ảnh HTTPS…" : "Dán liên kết YouTube, video hoặc ảnh HTTPS…"} aria-label="Liên kết media" maxLength={500}
          value={draft.mediaUrl} disabled={busy} onChange={(event) => update({ mediaUrl: event.target.value })} />
        <select aria-label="Loại liên kết media" disabled={busy} value={draft.postType}
          onChange={(event) => update({ postType: event.target.value })}>
          <option value="blog">Ảnh</option>{!submittingRecipe && <option value="video">Video</option>}
        </select>
      </div>}

      {!submittingRecipe && showRecipes && <div className="vp-thread-recipe-picker">
        <div className="vp-picker-head">
          <small>Gắn công thức có sẵn từ kho VeggieAI</small>
          {draft.recipeId && (
            <button type="button" className="vp-text-button" onClick={() => update({ recipeId: "" })}>
              <X size={13} /> Bỏ gắn
            </button>
          )}
        </div>
        {selectedRecipe && (
          <div className="vp-picker-selected">
            <Check size={15} aria-hidden="true" />
            <span>
              <strong>{selectedRecipe.title}</strong>
              <small>{categoryLabel(selectedRecipe.category)} · {amount(selectedRecipe.kcalPerServing)} kcal</small>
            </span>
          </div>
        )}
        <div className="vp-picker-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label="Tìm công thức để đính kèm"
            placeholder="Tìm theo tên món trong kho (ví dụ: phở, đậu hũ, salad)…"
            value={recipeSearch}
            onChange={(event) => setRecipeSearch(event.target.value)}
            disabled={busy || recipes.loading}
          />
        </div>
        {recipes.loading && <small>Đang tải kho công thức…</small>}
        {recipes.error && <span role="alert">Chưa tải được công thức.</span>}
        {!recipes.loading && !recipes.error && (
          choices.length ? (
            <div className="vp-picker-list" role="listbox" aria-label="Danh sách công thức">
              {choices.map((recipe) => {
                const num = String(recipeNumber(recipe.id));
                const active = String(draft.recipeId) === num;
                return (
                  <button
                    key={recipe.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={active ? "is-selected" : undefined}
                    onClick={() => update({ recipeId: active ? "" : num })}
                  >
                    <span>
                      <strong>{recipe.title}</strong>
                      <small>{categoryLabel(recipe.category)} · {amount(recipe.kcalPerServing)} kcal</small>
                    </span>
                    {active && <Check size={16} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <small>Không tìm thấy món phù hợp với “{recipeSearch}”.</small>
          )
        )}
      </div>}

      {error && <Notice error>{error}</Notice>}

      <div className="vp-thread-toolbar">
        <div>
          <input ref={fileInput} type="file" accept={submittingRecipe ? accept.split(",").filter(type => type.startsWith("image/")).join(",") : accept} hidden onChange={selectFile} />
          <button type="button" aria-label={submittingRecipe ? "Thêm ảnh món" : "Thêm ảnh hoặc video"} className="vp-icon" ref={mediaAction}
            disabled={busy} onClick={() => fileInput.current?.click()}><Image size={18} /><span>{submittingRecipe ? "Ảnh món" : "Ảnh / video"}</span></button>
          {!submittingRecipe && <button type="button" aria-label="Gắn công thức kho" title="Gắn công thức từ kho VeggieAI" className="vp-icon"
            disabled={busy} aria-expanded={showRecipes} onClick={() => setShowRecipes((open) => !open)}><CookingPot size={18} /><span>Gắn món kho</span></button>}
          <button type="button" aria-label="Thêm liên kết media" title="Dán link YouTube hoặc ảnh HTTPS" className="vp-icon"
            disabled={busy || !!attachment} aria-expanded={showLink} onClick={() => setShowLink((open) => !open)}>{mode === "video" ? <Video size={18} /> : <Link2 size={18} />}<span>{submittingRecipe ? "Liên kết ảnh" : "Link video / ảnh"}</span></button>
        </div>
      </div>

      <Button disabled={busy || (!draft.content.trim() && !draft.mediaUrl.trim() && !attachment)}>
        {busy ? stage || "Đang gửi…" : editPost ? "Lưu và gửi duyệt" : submittingRecipe ? "Gửi công thức để duyệt" : "Gửi duyệt"}
      </Button>
    </form>;

  return close ? <Dialog className="vp-community-dialog vp-social-dialog" title={title} busy={busy} close={close}>{form}</Dialog>
    : <div className="vp-thread-shell">
      <button className="vp-back" onClick={() => go("community")}><ArrowLeft size={18} />Cộng đồng</button>
      <div className="vp-page-head"><h1>{title}</h1></div>
      <div className="vp-social-composer-card">{form}</div>
    </div>;
}
