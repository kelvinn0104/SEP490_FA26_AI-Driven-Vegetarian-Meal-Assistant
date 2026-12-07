import React, { useRef, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { recipeImageUrl, uploadsApi } from '../../api';
import {
  SuperAdminReadOnlyBanner,
  ApiErrorBanner,
} from '../admin/AdminPrimitives';

export { SuperAdminReadOnlyBanner, ApiErrorBanner };
export const ReadOnlyBanner = SuperAdminReadOnlyBanner;

export const ImageUploadField = ({
  label,
  value,
  onChange,
  placeholder = 'https://... hoặc tải tệp ảnh từ máy',
  disabled = false,
}) => {
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState('');

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadErr('');
    try {
      const data = await uploadsApi.uploadImage(file);
      if (data?.url) {
        onChange(data.url);
      }
    } catch (err) {
      setUploadErr(err.message || 'Tải ảnh thất bại.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const previewSrc = value ? recipeImageUrl(value) : '';

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-xs font-semibold text-on-surface">{label}</label>
      )}
      <div className="flex items-center gap-2">
        <input
          type="text"
          disabled={disabled}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs text-on-surface font-mono focus:outline-none focus:border-primary disabled:opacity-60"
        />
        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Xóa đường dẫn ảnh"
            className="h-9 w-9 rounded-xl border border-outline-variant bg-surface-container-low hover:bg-surface-container text-on-surface-variant flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          disabled={uploading || disabled}
          onClick={() => fileInputRef.current?.click()}
          className="h-9 px-3 rounded-xl border border-outline-variant bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
        >
          {uploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{uploading ? 'Đang tải...' : 'Tải ảnh'}</span>
        </button>
      </div>
      {previewSrc && (
        <div className="pt-1">
          <img
            src={previewSrc}
            alt="Xem trước"
            className="h-16 w-24 object-cover rounded-lg border border-outline-variant bg-surface-container-low"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        </div>
      )}
      {uploadErr && <p className="text-[11px] text-error font-medium">{uploadErr}</p>}
    </div>
  );
};
