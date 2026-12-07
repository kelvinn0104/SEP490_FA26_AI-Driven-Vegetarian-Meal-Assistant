import { useState } from "react";
import {
  Award,
  CheckCircle2,
  Gift,
  MapPin,
  Navigation,
  PackageCheck,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { request } from "./api";
import { userError } from "./data";
import { Button, Dialog, Notice, PageHeading, State, useResource } from "./ui";

const SCAN_STATUS_LABELS = {
  vegan: { label: "Thuần chay 100%", tone: "ok" },
  vegetarian: { label: "Ăn chay (có sữa/trứng)", tone: "warn" },
  non_vegan: { label: "Không thuần chay", tone: "danger" },
  pending_review: { label: "Chờ thẩm định", tone: "neutral" },
};

const PRODUCT_CATEGORIES = [
  { value: "beverage", label: "Đồ uống" },
  { value: "snack", label: "Đồ ăn vặt" },
  { value: "sauce", label: "Gia vị & Nước chấm" },
  { value: "instant", label: "Thực phẩm chế biến sẵn" },
  { value: "supplement", label: "Thực phẩm bổ sung" },
];

export function ChallengesHub({ user, go, flash }) {
  const [search, setSearch] = useState("");
  const [activeChallenge, setActiveChallenge] = useState(null);
  const [dayNumber, setDayNumber] = useState(1);
  const [mealTitle, setMealTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const resource = useResource(
    (signal) => {
      const qs = new URLSearchParams();
      qs.set("status", "active");
      if (search.trim()) qs.set("search", search.trim());
      return request(`/challenges?${qs.toString()}`, undefined, "GET", signal);
    },
    [search],
  );

  const openCheckin = (challenge) => {
    if (!user) {
      go("login");
      return;
    }
    setActiveChallenge(challenge);
    setDayNumber(1);
    setMealTitle("");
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
      await request(`/challenges/${activeChallenge.id}/checkins`, {
        dayNumber: Number(dayNumber) || 1,
        mealTitle: mealTitle.trim(),
        notes: notes.trim() || null,
      });
      flash("Đã gửi điểm danh thử thách, chuyên gia sẽ sớm phản hồi.");
      setActiveChallenge(null);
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
          {items.map((item) => (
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
              <div className="vp-hub-card-actions">
                <Button onClick={() => openCheckin(item)}>
                  <Sparkles size={16} />
                  Điểm danh hôm nay
                </Button>
              </div>
            </article>
          ))}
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
        ingredientListRaw: ingredientListRaw.trim(),
      });
      flash("Đã gửi nhãn thực phẩm, chuyên gia Mod sẽ thẩm định sớm.");
      setProductName("");
      setBrand("");
      setBarcode("");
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
        <div className="vp-hub-grid">
          {items.map((item) => {
            const st = SCAN_STATUS_LABELS[item.veganStatus] || {
              label: item.veganStatusLabel || item.veganStatus,
              tone: "neutral",
            };
            return (
              <article key={item.id} className="vp-hub-card">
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
              </article>
            );
          })}
        </div>
      </State>

      {showSubmit && (
        <Dialog
          title="Gửi nhãn thực phẩm để kiểm định chay"
          close={() => !submitting && setShowSubmit(false)}
          busy={submitting}
        >
          <form className="vp-hub-form" onSubmit={handleSubmit}>
            {submitError && <Notice error>{submitError}</Notice>}
            <label>
              Tên sản phẩm
              <input
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Ví dụ: Nước tương lên men tự nhiên"
                required
              />
            </label>
            <div className="vp-hub-form-row">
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
                Mã vạch (tùy chọn)
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="893..."
                />
              </label>
            </div>
            <label>
              Nhóm sản phẩm
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Bảng thành phần ghi trên nhãn
              <textarea
                rows={4}
                value={ingredientListRaw}
                onChange={(e) => setIngredientListRaw(e.target.value)}
                placeholder="Nhập chính xác danh sách thành phần trên bao bì (vd: Đậu nành, nước, muối, E631...)"
                required
              />
            </label>
            <div className="vp-actions">
              <Button type="submit" disabled={submitting}>
                <Send size={16} />
                {submitting ? "Đang gửi..." : "Gửi thẩm định"}
              </Button>
              <Button type="button" secondary disabled={submitting} onClick={() => setShowSubmit(false)}>
                Hủy
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}

export function RewardsHub({ user, go, flash }) {
  const [search, setSearch] = useState("");
  const [selectedReward, setSelectedReward] = useState(null);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const resource = useResource(
    (signal) => {
      const qs = new URLSearchParams();
      qs.set("status", "active");
      if (search.trim()) qs.set("search", search.trim());
      return request(`/rewards?${qs.toString()}`, undefined, "GET", signal);
    },
    [search],
  );

  const openClaim = (reward) => {
    if (!user) {
      go("login");
      return;
    }
    setSelectedReward(reward);
    setNotes("");
    setSubmitError("");
  };

  const handleClaim = async (e) => {
    e.preventDefault();
    if (!selectedReward || submitting) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      await request(`/rewards/${selectedReward.id}/claims`, {
        notes: notes.trim() || null,
      });
      flash("Đã gửi yêu cầu đổi thưởng Mầm Xanh!");
      setSelectedReward(null);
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
      <PageHeading eyebrow="Tri ân sống xanh" title="Đổi Quà Mầm Xanh" />

      <div className="vp-hub-toolbar">
        <label className="vp-community-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm voucher, sách dinh dưỡng hoặc quà tặng xanh..."
          />
        </label>
      </div>

      <State
        resource={{ ...resource, data: items }}
        empty="Hiện chưa có phần thưởng khả dụng."
        emptyIcon={<Gift size={28} />}
      >
        <div className="vp-hub-grid">
          {items.map((reward) => {
            const remaining = Math.max(0, Number(reward.stockQuantity || 0) - Number(reward.claimedQuantity || 0));
            return (
              <article key={reward.id} className="vp-hub-card">
                <div className="vp-hub-card-top">
                  <span className="vp-hub-pill ok">{reward.pointsRequired} điểm Mầm Xanh</span>
                  <span className="vp-hub-pill neutral">{reward.categoryLabel || reward.category}</span>
                </div>
                <h2>{reward.title}</h2>
                <p className="vp-hub-desc">{reward.description || "Quà tặng dành riêng cho thành viên tích cực của VeggieAI."}</p>
                <dl className="vp-hub-meta">
                  <div>
                    <dt>Còn lại</dt>
                    <dd>{remaining} phần</dd>
                  </div>
                  <div>
                    <dt>Đã đổi</dt>
                    <dd>{reward.claimedQuantity || 0}</dd>
                  </div>
                </dl>
                <div className="vp-hub-card-actions">
                  <Button disabled={remaining === 0} onClick={() => openClaim(reward)}>
                    <Gift size={16} />
                    {remaining === 0 ? "Tạm hết quà" : "Đổi phần thưởng"}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </State>

      {selectedReward && (
        <Dialog
          title={`Xác nhận đổi: ${selectedReward.title}`}
          close={() => !submitting && setSelectedReward(null)}
          busy={submitting}
        >
          <form className="vp-hub-form" onSubmit={handleClaim}>
            {submitError && <Notice error>{submitError}</Notice>}
            <p className="vp-hub-desc">
              Mức quy đổi: <strong>{selectedReward.pointsRequired} điểm Mầm Xanh</strong>. Quản trị viên sẽ kiểm tra và gửi quà theo thông tin liên hệ của bạn.
            </p>
            <label>
              Ghi chú nhận quà (email / địa chỉ / lưu ý)
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Nhập thông tin nhận voucher hoặc quà tặng nếu cần..."
              />
            </label>
            <div className="vp-actions">
              <Button type="submit" disabled={submitting}>
                <Send size={16} />
                {submitting ? "Đang xử lý..." : "Xác nhận đổi"}
              </Button>
              <Button type="button" secondary disabled={submitting} onClick={() => setSelectedReward(null)}>
                Hủy
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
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
              <h2>{shop.name}</h2>
              <p className="vp-hub-desc">{shop.address}</p>
              {Array.isArray(shop.tags) && shop.tags.length > 0 && (
                <div className="vp-hub-tags">
                  {shop.tags.slice(0, 4).map((t) => (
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
