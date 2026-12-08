import { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  CheckCircle2,
  MapPin,
  Navigation,
  PackageCheck,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { request } from "./api";
import { uploadsApi } from "../api";
import { safeImage, userError } from "./data";
import { Button, Dialog, Notice, PageHeading, State, useResource } from "./ui";

const SCAN_STATUS_LABELS = {
  vegan: { label: "Thuần chay 100%", tone: "ok" },
  vegetarian: { label: "Ăn chay (có sữa/trứng)", tone: "warn" },
  non_vegan: { label: "Không thuần chay", tone: "danger" },
  pending_review: { label: "Chờ thẩm định", tone: "neutral" },
};

const CHECKIN_STATUS_LABELS = {
  pending: { label: "Chờ Mod duyệt", tone: "warn" },
  approved: { label: "Đã duyệt", tone: "ok" },
  rejected: { label: "Từ chối", tone: "danger" },
};

function readCachedCheckins(cacheKey) {
  if (!cacheKey || typeof sessionStorage === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(cacheKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCachedCheckins(cacheKey, list) {
  if (!cacheKey || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify(list.slice(0, 60)));
  } catch {
    // ignore quota errors
  }
}

function mergeCheckins(serverList, extraItem) {
  const base = Array.isArray(serverList) ? serverList : [];
  if (!extraItem) return base;
  const exists = base.some(
    (c) => (extraItem.id && c.id === extraItem.id)
      || (c.challengeId === extraItem.challengeId && c.dayNumber === extraItem.dayNumber && c.mealTitle === extraItem.mealTitle && c.createdAt === extraItem.createdAt),
  );
  return exists ? base : [extraItem, ...base];
}

const PRODUCT_CATEGORIES = [
  { value: "beverage", label: "Đồ uống & Sữa hạt" },
  { value: "snack", label: "Bánh kẹo" },
  { value: "condiment", label: "Gia vị" },
  { value: "noodle", label: "Mì & Đồ khô" },
  { value: "canned", label: "Đồ hộp" },
];

function UserImageUploadField({ label, value, onChange }) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadNote, setUploadNote] = useState("");

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError("");
    setUploadNote("");
    try {
      const data = await uploadsApi.uploadImage(file);
      if (data?.url) {
        onChange(data.url);
        if (data.provider === "appwrite" || String(data.url).includes("/storage/buckets/")) {
          setUploadNote("Đã tải ảnh lên Appwrite.");
        } else if (data.durable) {
          setUploadNote("Đã lưu ảnh lên Cloud Storage.");
        }
      }
    } catch (err) {
      setUploadError(err?.message || "Tải ảnh thất bại.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const previewUrl = safeImage(value?.trim());

  return (
    <div className="vp-hub-upload-field">
      <span className="vp-hub-upload-label">{label}</span>
      <div className="vp-hub-upload-row">
        <input
          type="text"
          value={value}
          onChange={(e) => {
            setUploadNote("");
            onChange(e.target.value);
          }}
          placeholder="https://... hoặc tải tệp ảnh từ máy"
        />
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleFile}
          hidden
        />
        <button
          type="button"
          className="vp-hub-upload-btn"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={15} aria-hidden="true" />
          <span>{uploading ? "Đang tải..." : "Tải ảnh"}</span>
        </button>
      </div>
      {previewUrl && (
        <div className="vp-hub-upload-preview">
          <img src={previewUrl} alt={label} />
          <div className="vp-hub-upload-meta">
            <strong>{uploadNote || "Xem trước ảnh đã gắn"}</strong>
            <span>{value}</span>
          </div>
          <button
            type="button"
            className="vp-hub-upload-clear"
            onClick={() => {
              setUploadNote("");
              onChange("");
            }}
            aria-label="Xóa ảnh"
            title="Xóa ảnh"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {uploadError && <p className="vp-hub-upload-err">{uploadError}</p>}
    </div>
  );
}

export function ChallengesHub({ user, go, flash }) {
  const [search, setSearch] = useState("");
  const [activeChallenge, setActiveChallenge] = useState(null);
  const [dayNumber, setDayNumber] = useState(1);
  const [mealTitle, setMealTitle] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const cacheKey = user ? `veggie_my_checkins_${user.id || user.email || "user"}` : "";
  const [myCheckins, setMyCheckins] = useState(() => readCachedCheckins(cacheKey));
  const [checkinReloadTick, setCheckinReloadTick] = useState(0);

  const resource = useResource(
    (signal) => {
      const qs = new URLSearchParams();
      qs.set("status", "active");
      if (search.trim()) qs.set("search", search.trim());
      return request(`/challenges?${qs.toString()}`, undefined, "GET", signal);
    },
    [search],
  );

  useEffect(() => {
    if (!user) {
      setMyCheckins([]);
      return;
    }
    setMyCheckins(readCachedCheckins(cacheKey));
    const controller = new AbortController();
    request("/challenges/my-checkins", undefined, "GET", controller.signal)
      .then((list) => {
        if (controller.signal.aborted || !Array.isArray(list)) return;
        setMyCheckins(list);
        writeCachedCheckins(cacheKey, list);
      })
      .catch(() => {
        // Fallback smoothly to cached/optimistic check-ins if endpoint is unavailable.
      });
    return () => controller.abort();
  }, [user, cacheKey, checkinReloadTick]);

  const checkinsByChallenge = useMemo(() => {
    const map = new Map();
    for (const entry of myCheckins) {
      const key = entry?.challengeId;
      if (!key) continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(entry);
    }
    return map;
  }, [myCheckins]);

  const openCheckin = (challenge, existingCheckins = []) => {
    if (!user) {
      go("login");
      return;
    }
    const maxDuration = Math.max(1, Number(challenge.durationDays) || 1);
    const latest = existingCheckins[0];
    let suggestedDay = 1;
    if (latest?.status === "rejected" && Number(latest.dayNumber) > 0) {
      suggestedDay = Math.min(maxDuration, Number(latest.dayNumber));
    } else if (existingCheckins.length > 0) {
      const maxSubmitted = existingCheckins.reduce((m, c) => Math.max(m, Number(c.dayNumber) || 0), 0);
      suggestedDay = Math.min(maxDuration, maxSubmitted + 1);
    }
    setActiveChallenge(challenge);
    setDayNumber(suggestedDay);
    setMealTitle("");
    setMediaUrl("");
    setNotes("");
    setSubmitError("");
  };

  const handleSubmitCheckin = async (e) => {
    e.preventDefault();
    if (!activeChallenge || submitting) return;
    if (!mealTitle.trim()) {
      setSubmitError("Vui lòng nhập tên bữa ăn bạn đã thực hiện.");
      return;
    }
    setSubmitting(true);
    setSubmitError("");
    try {
      const day = Number(dayNumber) || 1;
      const created = await request(`/challenges/${activeChallenge.id}/checkins`, {
        dayNumber: day,
        mealTitle: mealTitle.trim(),
        mediaUrl: mediaUrl.trim() || null,
        notes: notes.trim() || null,
      });
      const optimisticEntry = created && typeof created === "object"
        ? created
        : {
            id: `local-${Date.now()}`,
            challengeId: activeChallenge.id,
            challengeTitle: activeChallenge.title,
            dayNumber: day,
            mealTitle: mealTitle.trim(),
            mediaUrl: mediaUrl.trim() || null,
            notes: notes.trim() || null,
            status: "pending",
            createdAt: new Date().toLocaleString("vi-VN"),
          };
      setMyCheckins((prev) => {
        const next = mergeCheckins(prev, optimisticEntry);
        writeCachedCheckins(cacheKey, next);
        return next;
      });
      flash("Đã gửi điểm danh thử thách! Trạng thái: Chờ chuyên gia duyệt.");
      setActiveChallenge(null);
      setCheckinReloadTick((n) => n + 1);
      resource.reload();
    } catch (err) {
      setSubmitError(userError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const items = Array.isArray(resource.data) ? resource.data : [];

  return (
    <div className="vp-hub">
      <PageHeading
        eyebrow="Cộng đồng sống xanh"
        title="Thử thách Lối sống Chay"
      />

      <div className="vp-hub-toolbar">
        <label className="vp-community-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm thử thách 7 ngày, 14 ngày, giảm đạm động vật..."
          />
        </label>
      </div>

      <State
        resource={{ ...resource, data: items }}
        empty="Hiện chưa có thử thách nào đang mở."
        emptyIcon={<Award size={28} />}
      >
        <div className="vp-hub-grid">
          {items.map((item) => {
            const challengeCheckins = checkinsByChallenge.get(item.id) || [];
            const latestCheckin = challengeCheckins[0] || null;
            const latestStatusMeta = latestCheckin
              ? CHECKIN_STATUS_LABELS[latestCheckin.status] || CHECKIN_STATUS_LABELS.pending
              : null;
            const approvedDays = new Set(
              challengeCheckins.filter((c) => c.status === "approved").map((c) => c.dayNumber),
            ).size;
            const pendingCount = challengeCheckins.filter((c) => c.status === "pending").length;
            const duration = Math.max(1, Number(item.durationDays) || 1);
            const isCompleted = approvedDays >= duration;
            const actionLabel = !latestCheckin
              ? "Điểm danh hôm nay"
              : latestCheckin.status === "rejected"
                ? "Gửi lại điểm danh"
                : isCompleted
                  ? "Đã hoàn thành · Gửi thêm"
                  : "Điểm danh ngày tiếp theo";

            return (
              <article key={item.id} className="vp-hub-card">
                <div className="vp-hub-card-top">
                  <span className="vp-hub-pill">{item.categoryLabel || item.category}</span>
                  <span className="vp-hub-pill neutral">{item.difficultyLabel || item.difficulty}</span>
                </div>
                <h2>{item.title}</h2>
                <p className="vp-hub-desc">{item.description || "Đồng hành xây dựng thói quen ăn chay lành mạnh mỗi ngày."}</p>
                <dl className="vp-hub-meta">
                  <div>
                    <dt>Thời lượng</dt>
                    <dd>{item.durationDays} ngày</dd>
                  </div>
                  <div>
                    <dt>Tham gia</dt>
                    <dd>{item.participantsCount || 0} người</dd>
                  </div>
                  <div>
                    <dt>Huy hiệu</dt>
                    <dd>{item.badgeName || "Mầm Xanh"}</dd>
                  </div>
                </dl>
                {Array.isArray(item.dailyTasks) && item.dailyTasks.length > 0 && (
                  <ul className="vp-hub-list">
                    {item.dailyTasks.slice(0, 3).map((task, idx) => (
                      <li key={idx}>
                        <CheckCircle2 size={15} aria-hidden="true" />
                        <span>{task}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {latestCheckin && latestStatusMeta && (
                  <div className="vp-hub-checkin-box">
                    <div className="vp-hub-checkin-head">
                      <span>
                        Tiến độ: <strong>{approvedDays}/{duration} ngày đạt</strong>
                        {pendingCount > 0 ? ` · ${pendingCount} chờ duyệt` : ""}
                      </span>
                      <span className={`vp-hub-pill ${latestStatusMeta.tone}`}>
                        {latestStatusMeta.label}
                      </span>
                    </div>
                    <p className="vp-hub-checkin-latest">
                      <strong>Ngày {latestCheckin.dayNumber}:</strong> {latestCheckin.mealTitle}
                      {latestCheckin.createdAt ? ` · ${latestCheckin.createdAt}` : ""}
                    </p>
                    {latestCheckin.nutritionistComment && (
                      <p className="vp-hub-note">
                        <strong>Phản hồi {latestCheckin.reviewedByName || "chuyên gia"}:</strong>{" "}
                        {latestCheckin.nutritionistComment}
                      </p>
                    )}
                    {challengeCheckins.length > 1 && (
                      <div className="vp-hub-tags">
                        {challengeCheckins.slice(0, 4).map((entry) => {
                          const entryMeta = CHECKIN_STATUS_LABELS[entry.status] || CHECKIN_STATUS_LABELS.pending;
                          return (
                            <span
                              key={entry.id || `${entry.dayNumber}-${entry.createdAt}`}
                              className={`vp-hub-tag ${entryMeta.tone}`}
                            >
                              Ngày {entry.dayNumber} ({entryMeta.label})
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                <div className="vp-hub-card-actions">
                  <Button secondary={isCompleted} onClick={() => openCheckin(item, challengeCheckins)}>
                    <Sparkles size={16} />
                    {actionLabel}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </State>

      {activeChallenge && (
        <Dialog
          title={`Điểm danh: ${activeChallenge.title}`}
          close={() => !submitting && setActiveChallenge(null)}
          busy={submitting}
        >
          <form className="vp-hub-form" onSubmit={handleSubmitCheckin}>
            {submitError && <Notice error>{submitError}</Notice>}
            <label>
              Ngày thứ mấy trong thử thách
              <input
                type="number"
                min={1}
                max={activeChallenge.durationDays || 90}
                value={dayNumber}
                onChange={(e) => setDayNumber(e.target.value)}
                required
              />
            </label>
            <label>
              Tên bữa ăn bạn đã thực hiện
              <input
                type="text"
                value={mealTitle}
                onChange={(e) => setMealTitle(e.target.value)}
                placeholder="Ví dụ: Cơm gạo lứt đậu hũ sốt nấm"
                required
              />
            </label>
            <UserImageUploadField
              label="Ảnh bữa ăn (tùy chọn)"
              value={mediaUrl}
              onChange={setMediaUrl}
            />
            <label>
              Ghi chú / Cảm nhận (tùy chọn)
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Chia sẻ nguyên liệu, khẩu vị hoặc thắc mắc dinh dưỡng..."
              />
            </label>
            <div className="vp-actions">
              <Button type="submit" disabled={submitting}>
                <Send size={16} />
                {submitting ? "Đang gửi..." : "Gửi điểm danh"}
              </Button>
              <Button type="button" secondary disabled={submitting} onClick={() => setActiveChallenge(null)}>
                Hủy
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}

export function ProductScansHub({ user, go, flash }) {
  const [search, setSearch] = useState("");
  const [showSubmit, setShowSubmit] = useState(false);
  const [productName, setProductName] = useState("");
  const [brand, setBrand] = useState("");
  const [barcode, setBarcode] = useState("");
  const [category, setCategory] = useState("beverage");
  const [imageUrl, setImageUrl] = useState("");
  const [labelImageUrl, setLabelImageUrl] = useState("");
  const [ingredientListRaw, setIngredientListRaw] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const resource = useResource(
    (signal) => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      return request(`/productscans?${qs.toString()}`, undefined, "GET", signal);
    },
    [search],
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      go("login");
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      await request("/productscans/submit", {
        productName: productName.trim(),
        brand: brand.trim(),
        barcode: barcode.trim() || null,
        category,
        imageUrl: imageUrl.trim() || null,
        labelImageUrl: labelImageUrl.trim() || null,
        ingredientListRaw: ingredientListRaw.trim(),
      });
      flash("Đã gửi nhãn thực phẩm, chuyên gia Mod sẽ thẩm định sớm.");
      setProductName("");
      setBrand("");
      setBarcode("");
      setCategory("beverage");
      setImageUrl("");
      setLabelImageUrl("");
      setIngredientListRaw("");
      setShowSubmit(false);
      resource.reload();
    } catch (err) {
      setSubmitError(userError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const items = Array.isArray(resource.data) ? resource.data : [];

  return (
    <div className="vp-hub">
      <PageHeading
        eyebrow="Minh bạch nhãn thực phẩm"
        title="Tra cứu & Kiểm định Sản phẩm Chay"
      >
        <Button onClick={() => (user ? setShowSubmit(true) : go("login"))}>
          <PackageCheck size={16} />
          Gửi nhãn kiểm định
        </Button>
      </PageHeading>

      <div className="vp-hub-toolbar">
        <label className="vp-community-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên sản phẩm, thương hiệu hoặc mã vạch..."
          />
        </label>
      </div>

      <State
        resource={{ ...resource, data: items }}
        empty="Chưa có sản phẩm phù hợp."
        emptyIcon={<PackageCheck size={28} />}
      >
        <div className="vp-hub-grid vp-hub-grid-wide">
          {items.map((item) => {
            const st = SCAN_STATUS_LABELS[item.veganStatus] || {
              label: item.veganStatusLabel || item.veganStatus,
              tone: "neutral",
            };
            const frontImg = safeImage(item.imageUrl);
            const ocrImg = safeImage(item.labelImageUrl);
            return (
              <article key={item.id} className="vp-hub-card vp-hub-card-scan">
                {(frontImg || ocrImg) && (
                  <div className="vp-hub-scan-media">
                    {frontImg && <img src={frontImg} alt={item.productName} />}
                    {ocrImg && (
                      <a href={ocrImg} target="_blank" rel="noreferrer" className="vp-hub-ocr-link">
                        <img src={ocrImg} alt={`Nhãn thành phần ${item.productName}`} />
                        <span>Ảnh nhãn OCR</span>
                      </a>
                    )}
                  </div>
                )}
                <div className="vp-hub-scan-body">
                  <div className="vp-hub-card-top">
                    <span className={`vp-hub-pill ${st.tone}`}>{st.label}</span>
                    <span className="vp-hub-pill neutral">{item.categoryLabel || item.category}</span>
                  </div>
                  <h2>{item.productName}</h2>
                  <p className="vp-hub-sub">
                    {item.brand || "Thương hiệu chưa rõ"}
                    {item.barcode ? ` · Mã: ${item.barcode}` : ""}
                  </p>
                  <p className="vp-hub-desc">
                    <strong>Thành phần:</strong> {item.ingredientListRaw}
                  </p>
                  {Array.isArray(item.flaggedNonVeganIngredients) && item.flaggedNonVeganIngredients.length > 0 && (
                    <p className="vp-hub-flag">
                      <ShieldAlert size={15} aria-hidden="true" />
                      Cần lưu ý: {item.flaggedNonVeganIngredients.join(", ")}
                    </p>
                  )}
                  {item.nutritionistNotes && (
                    <p className="vp-hub-note">Nhận xét chuyên gia: {item.nutritionistNotes}</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </State>

      {showSubmit && (
        <Dialog
          title="Gửi Sản Phẩm Vào Kho Thẩm Định"
          close={() => !submitting && setShowSubmit(false)}
          busy={submitting}
          className="vp-hub-dialog-wide"
        >
          <form className="vp-hub-form vp-hub-form-landscape" onSubmit={handleSubmit}>
            {submitError && (
              <div className="vp-hub-form-full">
                <Notice error>{submitError}</Notice>
              </div>
            )}
            <div className="vp-hub-form-col">
              <label>
                Tên sản phẩm *
                <input
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Ví dụ: Sữa hạt óc chó hạnh nhân..."
                  required
                />
              </label>
              <div className="vp-hub-form-row-3">
                <label>
                  Mã vạch
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="893..."
                  />
                </label>
                <label>
                  Thương hiệu
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Tên hãng"
                  />
                </label>
                <label>
                  Ngành hàng
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Bảng thành phần trên bao bì *
                <textarea
                  rows={4}
                  value={ingredientListRaw}
                  onChange={(e) => setIngredientListRaw(e.target.value)}
                  placeholder="Nhập chính xác danh sách thành phần trên bao bì (vd: Đậu nành, nước, muối, E631...)"
                  required
                />
              </label>
            </div>

            <div className="vp-hub-form-col">
              <UserImageUploadField
                label="Ảnh mặt trước bao bì (URL hoặc tải ảnh lên)"
                value={imageUrl}
                onChange={setImageUrl}
              />
              <UserImageUploadField
                label="Ảnh chụp bảng nhãn thành phần OCR (URL hoặc tải ảnh lên)"
                value={labelImageUrl}
                onChange={setLabelImageUrl}
              />
            </div>

            <div className="vp-actions vp-hub-actions-end vp-hub-form-full">
              <Button type="button" secondary disabled={submitting} onClick={() => setShowSubmit(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={submitting}>
                <Send size={16} />
                {submitting ? "Đang gửi..." : "Gửi thẩm định"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}

export function cleanDisplayLabel(text = "") {
  return String(text || "")
    .replace(/\s*[\[(]\s*(?:demo|dummy|test)\s*[\])]/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function VeganShopsHub({ flash }) {
  const [keyword, setKeyword] = useState("");
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);

  const resource = useResource(
    (signal) => {
      const qs = new URLSearchParams();
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      if (coords) {
        qs.set("lat", String(coords.lat));
        qs.set("lng", String(coords.lng));
        qs.set("radiusKm", "15");
      }
      qs.set("take", "30");
      return request(`/vegan-shops?${qs.toString()}`, undefined, "GET", signal);
    },
    [keyword, coords],
  );

  const detectLocation = () => {
    if (!navigator.geolocation) {
      flash("Trình duyệt không hỗ trợ định vị.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
        flash("Đã cập nhật vị trí tìm quán chay quanh bạn.");
      },
      () => {
        setLocating(false);
        flash("Không lấy được vị trí, hiển thị tất cả quán chay nổi bật.");
      },
      { timeout: 8000 },
    );
  };

  const shops = Array.isArray(resource.data) ? resource.data : [];

  return (
    <div className="vp-hub">
      <PageHeading eyebrow="Bản đồ ẩm thực xanh" title="Quán Chay Gần Bạn">
        <Button secondary onClick={detectLocation} disabled={locating}>
          <Navigation size={16} />
          {locating ? "Đang định vị..." : coords ? "Cập nhật vị trí" : "Tìm quanh tôi"}
        </Button>
      </PageHeading>

      <div className="vp-hub-toolbar">
        <label className="vp-community-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm tên quán, quận/huyện hoặc món chay (lẩu, cơm chay, buffet...)"
          />
        </label>
      </div>

      <State
        resource={{ ...resource, data: shops }}
        empty="Chưa tìm thấy quán chay phù hợp."
        emptyIcon={<MapPin size={28} />}
      >
        <div className="vp-hub-grid">
          {shops.map((shop) => (
            <article key={shop.id} className="vp-hub-card">
              <div className="vp-hub-card-top">
                <span className="vp-hub-pill ok">
                  <MapPin size={13} aria-hidden="true" />
                  {shop.distanceKm != null ? `${Number(shop.distanceKm).toFixed(1)} km` : "Quán chay"}
                </span>
                {shop.phone && <span className="vp-hub-pill neutral">{shop.phone}</span>}
              </div>
              <h2>{cleanDisplayLabel(shop.name)}</h2>
              <p className="vp-hub-desc">{shop.address}</p>
              {Array.isArray(shop.tags) && shop.tags.length > 0 && (
                <div className="vp-hub-tags">
                  {shop.tags
                    .map((t) => cleanDisplayLabel(t))
                    .filter(Boolean)
                    .slice(0, 4)
                    .map((t) => (
                      <span key={t} className="vp-hub-tag">{t}</span>
                    ))}
                </div>
              )}
              {shop.latitude != null && shop.longitude != null && (
                <div className="vp-hub-card-actions">
                  <a
                    className="vp-button secondary"
                    href={`https://www.google.com/maps/search/?api=1&query=${shop.latitude},${shop.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MapPin size={16} />
                    Mở Google Maps
                  </a>
                </div>
              )}
            </article>
          ))}
        </div>
      </State>
    </div>
  );
}
