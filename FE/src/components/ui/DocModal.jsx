import React from 'react';
import { Terminal } from 'lucide-react';
import { Modal } from '../admin/AdminPrimitives';

export const DocModal = ({ isOpen, onClose }) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Tài liệu Kiến trúc & REST API VeggieAI"
      subtitle="Đồng bộ Web Admin, Web User & Mobile"
      headerIcon={<Terminal className="w-5 h-5" aria-hidden="true" />}
      size="md"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl bg-primary text-on-primary font-semibold text-xs hover:bg-primary-container cursor-pointer"
        >
          Đã hiểu
        </button>
      }
    >
      <div className="space-y-4 text-xs">
        <div>
          <h4 className="font-bold text-sm text-on-surface mb-1">
            Kiến trúc Phân quyền & Vận hành Thực dưỡng
          </h4>
          <p className="text-on-surface-variant leading-relaxed">
            VeggieAI vận hành trên ASP.NET Core + Entity Framework Core + PostgreSQL. Hệ thống phân tách rõ hai vai trò quản trị (<b>SuperAdmin</b> quản trị hạ tầng, tài khoản, phân quyền &amp; xem giám sát; <b>Mod</b> điều phối toàn bộ nội dung, công thức, vi chất &amp; cộng đồng theo ma trận quyền RBAC động) cùng tài khoản hội viên (<b>User</b>).
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant font-mono space-y-1 text-[11px]">
          <p className="text-primary font-bold">POST /api/ai/recipe/parse-macros</p>
          <p className="text-on-surface-variant">Authorization: Bearer &lt;JWT_ACCESS_TOKEN&gt;</p>
          <p className="text-on-surface-variant">Content-Type: application/json</p>
          <div className="mt-2 text-on-surface-variant">
            &#123; &quot;recipeText&quot;: &quot;200g đậu hũ non, 100g nấm đùi gà&quot; &#125;
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant font-mono space-y-1 text-[11px]">
          <p className="text-primary font-bold">POST /api/uploads/image</p>
          <p className="text-on-surface-variant">Authorization: Bearer &lt;JWT_ACCESS_TOKEN&gt;</p>
          <p className="text-on-surface-variant">Content-Type: multipart/form-data (file &le; 5MB)</p>
        </div>
      </div>
    </Modal>
  );
};
