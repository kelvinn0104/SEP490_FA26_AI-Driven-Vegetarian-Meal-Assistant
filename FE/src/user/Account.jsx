import { useAuth } from "../context/AuthContext";
import { setStoredUser } from "../api/client";
import { useState, useEffect, useRef } from "react";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useResource, Button, Notice, PageHeading } from "./ui";
import { listOf, userError, amount } from "./data";
import { request } from "./api";

const allergyNames = {
  peanut: "Đậu phộng (lạc)",
  soy: "Đậu nành",
  "tree nuts": "Các loại hạt cây",
  sesame: "Mè (vừng)",
  mushroom: "Nấm",
  gluten: "Gluten (lúa mì và một số ngũ cốc)",
};

const bmiCategoryLabels = {
  underweight: "Thiếu cân",
  normal: "Cân nặng bình thường",
  overweight: "Thừa cân",
  obese: "Béo phì",
};

function bmiLabel(category) {
  if (!category) return "";
  return bmiCategoryLabels[String(category).trim().toLowerCase()] || category;
}

function allergyLabel(allergy) {
  return (
    allergy.nameVi ||
    allergyNames[allergy.name?.trim().toLowerCase()] ||
    allergy.name
  );
}
export function Profile({ flash, go, fromPlanner }) {
  const { user, setUser } = useAuth();
  const resource = useResource(() => request("/health-profile"), []);
  const allergens = useResource(() => request("/allergies"), []);
  const [form, setForm] = useState({
    gender: "",
    dateOfBirth: "",
    heightCm: "",
    weightKg: "",
    activityLevel: "",
    healthGoal: "",
    allergyIds: [],
  });
  const [noKnownAllergies, setNoKnownAllergies] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [stage, setStage] = useState(1);
  const stageHeading = useRef(null);
  const formCard = useRef(null);
  const lastStage = useRef(stage);
  useEffect(() => {
    if (stage === lastStage.current) return;
    lastStage.current = stage;
    stageHeading.current?.focus({ preventScroll: true });
    formCard.current?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [stage]);
  const [saved, setSaved] = useState(false);
  const [allergiesChanged, setAllergiesChanged] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (resource.data) {
      const p = resource.data;
      setNoKnownAllergies((p.allergyIds || p.allergies || []).length === 0);
      setForm({
        gender: p.gender || "female",
        dateOfBirth: p.dateOfBirth?.slice(0, 10) || "",
        heightCm: p.heightCm || "",
        weightKg: p.weightKg || "",
        activityLevel: p.activityLevel || "moderate",
        healthGoal: p.healthGoal || "maintain",
        allergyIds:
          p.allergyIds || p.allergies?.map((a) => a.id ?? a.allergyId) || [],
      });
    }
  }, [resource.data]);
  const field = (key) => (e) =>
    setForm((p) => ({ ...p, [key]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    if (saving.current) return;
    if (stage === 1) {
      const birth = new Date(form.dateOfBirth + "T12:00:00");
      const today = new Date();
      let age = today.getFullYear() - birth.getFullYear();
      if (
        today.getMonth() < birth.getMonth() ||
        (today.getMonth() === birth.getMonth() &&
          today.getDate() < birth.getDate())
      )
        age--;
      if (!Number.isFinite(age) || age < 10 || age > 120) {
        setError("Độ tuổi hiện hỗ trợ từ 10 đến 120.");
        return;
      }
      setError("");
      setStage(2);
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      if (
        allergens.error ||
        allergens.loading ||
        (resource.error && resource.error.status !== 404) ||
        resource.loading
      )
        throw new Error(
          "Cần tải đầy đủ hồ sơ và danh mục dị ứng trước khi lưu để bảo toàn dữ liệu.",
        );
      if (!form.allergyIds.length && !noKnownAllergies) {
        throw new Error(
          "Chọn thực phẩm bạn bị dị ứng hoặc xác nhận không có dị ứng đã biết.",
        );
      }
      await request(
        "/health-profile",
        {
          ...form,
          heightCm: Number(form.heightCm),
          weightKg: Number(form.weightKg),
        },
        "PUT",
      );
      const before = resource.data?.allergyIds || resource.data?.allergies?.map(item => item.id ?? item.allergyId) || [];
      setAllergiesChanged(form.allergyIds.length !== before.length || form.allergyIds.some(id => !before.includes(id)));
      const updatedUser = { ...user, hasHealthProfile: true };
      setUser(updatedUser);
      setStoredUser(updatedUser);
      flash("Đã lưu hồ sơ sức khỏe.");
      setSaved(true);
      resource.reload();
    } catch (e) {
      setError(userError(e));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  if (saved)
    return (
      <section className="vp-profile-complete">
        <h1>Hồ sơ đã lưu.</h1>
        {allergiesChanged && <Notice>Đã cập nhật dị ứng. Kiểm tra các món trong thực đơn cũ trước khi dùng.</Notice>}
        <div className="vp-actions">
          <Button onClick={() => go(fromPlanner ? "create-plan" : "planner")}>
            {fromPlanner ? "Tiếp tục tạo thực đơn" : "Xem thực đơn"}
          </Button>
        </div>
        <button
          className="vp-text-button"
          onClick={() => {
            setSaved(false);
            setStage(1);
          }}
        >
          Xem lại hồ sơ
        </button>
      </section>
    );
  return (
    <div className="vp-narrow vp-profile-shell">
      <button type="button" className={fromPlanner ? "vp-back" : "vp-back vp-desktop-back"} onClick={() => go(fromPlanner ? "planner" : "me")}>
        <ArrowLeft size={17} aria-hidden="true" /> {fromPlanner ? "Về thực đơn" : "Cá nhân"}
      </button>
      <PageHeading title="Hồ sơ sức khỏe" />
      <p className="vp-profile-lead">
        {resource.data
          ? "Kiểm tra thông tin đã lưu trước khi cập nhật."
          : "Thêm chỉ số và dị ứng để tạo thực đơn theo nhu cầu của bạn."}
      </p>
      {resource.data && (
        <details className="vp-saved-profile" open>
          <summary>Chỉ số từ hồ sơ đã lưu</summary>
          <section className="vp-profile-summary">
            <div>
              <span>BMI</span>
              <strong>{amount(resource.data.bmi)}</strong>
              <small>{bmiLabel(resource.data.bmiCategory)}</small>
            </div>
            <div>
              <span>Nhu cầu mỗi ngày</span>
              <strong>
                {amount(resource.data.tdee)} <small>kcal</small>
              </strong>
            </div>
            <div>
              <span>Mục tiêu đạm</span>
              <strong>
                {amount(resource.data.targets?.proteinG)} <small>g</small>
              </strong>
            </div>
          </section>
        </details>
      )}
      {resource.data?.needsUpdate && (
        <Notice>
          Hồ sơ đã lâu chưa cập nhật. Kiểm tra lại chỉ số để thực đơn phù hợp hơn.
        </Notice>
      )}
      {resource.error && resource.error.status !== 404 && (
        <Notice error>
          {userError(resource.error)}{" "}
          <button onClick={resource.reload}>Thử tải lại</button>
        </Notice>
      )}
      {allergens.error && (
        <Notice error>
          Chưa tải được danh mục dị ứng.{" "}
          <button onClick={allergens.reload}>Thử lại</button>
        </Notice>
      )}
      {resource.loading && <p role="status">Đang tải hồ sơ…</p>}
      <form ref={formCard} className="vp-panel vp-profile-form" onSubmit={save}>
        <div className="vp-profile-stepper" role="group" aria-label="Các bước hồ sơ">
          <button
            type="button"
            aria-current={stage === 1 ? "step" : undefined}
            disabled={busy}
            onClick={() => { setError(""); setStage(1); }}
          >
            Chỉ số cơ thể
          </button>
          <button
            type="button"
            aria-current={stage === 2 ? "step" : undefined}
            disabled={busy || resource.loading || (!resource.data && stage === 1)}
            onClick={(event) => { if (stage === 1) event.currentTarget.form?.requestSubmit(); }}
          >
            Nhu cầu & dị ứng
          </button>
        </div>
        <div className="vp-flow-step" aria-live="polite">
          <h2
            ref={stageHeading}
            tabIndex={-1}
            className="vp-profile-stage-heading"
          >
            {stage === 1 ? "Chỉ số cơ thể" : "Nhu cầu và dị ứng"}
          </h2>
        </div>
          <fieldset
            className="vp-profile-fields"
            disabled={
              busy ||
              resource.loading ||
              (!!resource.error && resource.error.status !== 404)
            }
          >
            <div className="vp-form-grid">
              {stage === 1 && (
                <>
                  <label>
                    Giới tính
                    <select
                      required
                      value={form.gender}
                      onChange={field("gender")}
                    >
                      <option value="" disabled>
                        Chọn giới tính
                      </option>
                      <option value="female">Nữ</option>
                      <option value="male">Nam</option>
                    </select>
                  </label>
                  <label>
                    Ngày sinh
                    <input
                      type="date"
                      required
                      max={new Date().toLocaleDateString("en-CA")}
                      value={form.dateOfBirth}
                      onChange={field("dateOfBirth")}
                    />
                  </label>
                  <label>
                    Chiều cao (cm)
                    <input
                      type="number"
                      required
                      min="50"
                      max="250"
                      step="0.1"
                      value={form.heightCm}
                      onChange={field("heightCm")}
                    />
                  </label>
                  <label>
                    Cân nặng (kg)
                    <input
                      type="number"
                      required
                      min="20"
                      max="300"
                      step="0.1"
                      value={form.weightKg}
                      onChange={field("weightKg")}
                    />
                  </label>
                </>
              )}
              {stage === 2 && (
                <>
                  <label>
                    Vận động
                    <select
                      required
                      value={form.activityLevel}
                      onChange={field("activityLevel")}
                    >
                      <option value="" disabled>
                        Chọn mức vận động
                      </option>
                      <option value="sedentary">Ít vận động</option>
                      <option value="light">Vận động nhẹ</option>
                      <option value="moderate">Vận động vừa phải</option>
                      <option value="active">Vận động nhiều</option>
                      <option value="very_active">Vận động rất nhiều</option>
                    </select>
                  </label>
                  <label>
                    Mục tiêu
                    <select
                      required
                      value={form.healthGoal}
                      onChange={field("healthGoal")}
                    >
                      <option value="" disabled>
                        Chọn mục tiêu
                      </option>
                      <option value="maintain">Duy trì cân nặng</option>
                      <option value="loss">Giảm cân</option>
                      <option value="gain">Tăng cân</option>
                    </select>
                  </label>
                </>
              )}
            </div>
            {stage === 2 && (
              <fieldset>
                <legend>Dị ứng thực phẩm</legend>
                <p className="vp-allergy-help">
                  Chọn tất cả thực phẩm bạn bị dị ứng. Bạn có thể cập nhật lại
                  bất cứ lúc nào.
                </p>
                <div className="vp-allergy-selection">
                  <span role="status">
                    {form.allergyIds.length
                      ? `Đã chọn ${form.allergyIds.length} mục`
                      : noKnownAllergies
                        ? "Không có dị ứng đã biết"
                        : "Chưa xác nhận thông tin dị ứng"}
                  </span>
                  {form.allergyIds.length > 0 && (
                    <button
                      type="button"
                      className="vp-text-button"
                      onClick={() => {
                        setForm((p) => ({ ...p, allergyIds: [] }));
                        setNoKnownAllergies(false);
                      }}
                    >
                      Bỏ chọn tất cả
                    </button>
                  )}
                </div>
                {allergens.error ? (
                  <Notice error>
                    Chưa tải được danh mục dị ứng. Không thể lưu hồ sơ lúc này.
                  </Notice>
                ) : allergens.loading ? (
                  <p>Đang tải…</p>
                ) : (
                  <div className="vp-allergy-options">
                    {listOf(allergens.data).map((a) => (
                      <label className="vp-check" key={a.id}>
                        <input
                          type="checkbox"
                          checked={form.allergyIds.includes(a.id)}
                          onChange={(e) => {
                            setNoKnownAllergies(false);
                            setForm((p) => ({
                              ...p,
                              allergyIds: e.target.checked
                                ? [...p.allergyIds, a.id]
                                : p.allergyIds.filter((id) => id !== a.id),
                            }));
                          }}
                        />
                        <span>{allergyLabel(a)}</span>
                      </label>
                    ))}
                    {!listOf(allergens.data).length && (
                      <p>
                        Danh mục dị ứng hiện chưa có mục để chọn. Các lựa chọn
                        đã lưu được giữ nguyên.
                      </p>
                    )}
                  </div>
                )}
                <label className="vp-check vp-no-allergies">
                  <input
                    type="checkbox"
                    checked={noKnownAllergies}
                    disabled={allergens.loading || !!allergens.error}
                    onChange={(e) => {
                      setNoKnownAllergies(e.target.checked);
                      if (e.target.checked)
                        setForm((p) => ({ ...p, allergyIds: [] }));
                    }}
                  />
                  Không có dị ứng thực phẩm đã biết
                </label>
                <small>
                  Thông tin dị ứng chỉ được cập nhật khi bạn bấm Lưu hồ sơ.
                </small>
              </fieldset>
            )}
          </fieldset>
          {error && <Notice error>{error}</Notice>}
          <div className="vp-actions vp-profile-actions">
            <Button
              disabled={
                busy ||
                resource.loading ||
                (!!resource.error && resource.error.status !== 404) ||
                allergens.loading ||
                !!allergens.error
              }
            >
              {busy ? "Đang lưu…" : stage === 1 ? "Tiếp tục" : "Lưu hồ sơ"}
            </Button>
            {stage === 2 && (
              <button
                type="button"
                className="vp-text-button"
                disabled={busy}
                onClick={() => setStage(1)}
              >
                Quay lại chỉ số
              </button>
            )}
          </div>
        </form>
    </div>
  );
}
export function Account({ user, go }) {
  const { setUser } = useAuth();
  const [name, setName] = useState(user.displayName || user.name || "");
  const [password, setPassword] = useState({
    currentPassword: "",
    newPassword: "",
    confirmNewPassword: "",
  });
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const save = async (e, changePassword) => {
    e.preventDefault();
    if (busy) return;
    if (changePassword && password.newPassword !== password.confirmNewPassword) {
      setError("Mật khẩu mới xác nhận không khớp.");
      return;
    }
    setBusy(true);
    setMessage("");
    setError("");
    try {
      if (changePassword) {
        await request("/Auth/change-password", {
          currentPassword: password.currentPassword,
          newPassword: password.newPassword,
        });
        setPassword({ currentPassword: "", newPassword: "", confirmNewPassword: "" });
        setMessage("Đã đổi mật khẩu thành công.");
      } else {
        const saved = await request(
          "/Auth/me",
          { displayName: name.trim() },
          "PUT",
        );
        if (!saved?.email)
          throw new Error("Chưa nhận được thông tin tài khoản đã cập nhật.");
        const next = { ...user, ...saved };
        setStoredUser(next);
        setUser(next);
        setMessage("Đã cập nhật tên hiển thị.");
      }
    } catch (e) {
      setError(userError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="vp-settings-shell">
      {go && (
        <button type="button" className="vp-back vp-desktop-back" onClick={() => go("me")}>
          <ArrowLeft size={17} /> Cá nhân
        </button>
      )}
      <PageHeading title="Tài khoản" />
      <div className="vp-settings-layout">
        {error && <Notice error>{error}</Notice>}
        {message && <Notice>{message}</Notice>}
        <form className="vp-panel" onSubmit={(e) => save(e, false)}>
          <h2>Thông tin của bạn</h2>
          <label>
            Email
            <input value={user.email || ""} readOnly autoComplete="email" />
            <span className="vp-field-hint">Email dùng để đăng nhập và nhận thông báo, không thể đổi.</span>
          </label>
          <label>
            Tên hiển thị
            <input
              required
              minLength={2}
              maxLength={100}
              value={name}
              placeholder="Tên hiển thị của bạn"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <Button disabled={busy || !name.trim()}>Lưu thay đổi</Button>
        </form>
        <form className="vp-panel" onSubmit={(e) => save(e, true)}>
          <h2>Đổi mật khẩu</h2>
          <label>
            Mật khẩu hiện tại
            <div className="vp-password-wrapper">
              <input
                required
                type={showCurrentPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password.currentPassword}
                placeholder="Nhập mật khẩu hiện tại"
                onChange={(e) =>
                  setPassword((p) => ({ ...p, currentPassword: e.target.value }))
                }
              />
              <button
                type="button"
                className="vp-password-toggle"
                aria-label={showCurrentPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                title={showCurrentPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                onClick={() => setShowCurrentPassword((v) => !v)}
              >
                {showCurrentPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          <label>
            Mật khẩu mới
            <div className="vp-password-wrapper">
              <input
                required
                minLength={8}
                type={showNewPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password.newPassword}
                placeholder="Tối thiểu 8 ký tự"
                onChange={(e) =>
                  setPassword((p) => ({ ...p, newPassword: e.target.value }))
                }
              />
              <button
                type="button"
                className="vp-password-toggle"
                aria-label={showNewPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                title={showNewPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                onClick={() => setShowNewPassword((v) => !v)}
              >
                {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          <label>
            Xác nhận mật khẩu mới
            <div className="vp-password-wrapper">
              <input
                required
                minLength={8}
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password.confirmNewPassword}
                placeholder="Nhập lại mật khẩu mới"
                onChange={(e) =>
                  setPassword((p) => ({ ...p, confirmNewPassword: e.target.value }))
                }
              />
              <button
                type="button"
                className="vp-password-toggle"
                aria-label={showConfirmPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                title={showConfirmPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                onClick={() => setShowConfirmPassword((v) => !v)}
              >
                {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {password.confirmNewPassword.length > 0 && (
              <span className={`vp-field-hint ${password.newPassword === password.confirmNewPassword ? "is-ok" : "is-error"}`}>
                {password.newPassword === password.confirmNewPassword ? "✓ Mật khẩu mới trùng khớp" : "Mật khẩu xác nhận chưa khớp"}
              </span>
            )}
          </label>
          <Button disabled={busy || (password.confirmNewPassword.length > 0 && password.newPassword !== password.confirmNewPassword)}>
            Đổi mật khẩu
          </Button>
        </form>
      </div>
    </div>
  );
}
