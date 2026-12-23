import mongoose, { type Document, Schema } from 'mongoose';
import { STORAGE_PROVIDERS, type StorageProvider } from '../config/constants';

export interface IUploadedAsset extends Document {
  _id: mongoose.Types.ObjectId;
  storageKey: string;
  provider: StorageProvider;
  ownerId: mongoose.Types.ObjectId;
  url: string;
  createdAt: Date;
}

const uploadedAssetSchema = new Schema<IUploadedAsset>(
  {
    storageKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    provider: {
      type: String,
      enum: STORAGE_PROVIDERS,
      required: true,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    url: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

uploadedAssetSchema.index({ storageKey: 1, provider: 1 }, { unique: true });

export const UploadedAssetModel = mongoose.models.UploadedAsset
  ? (mongoose.models.UploadedAsset as mongoose.Model<IUploadedAsset>)
  : mongoose.model<IUploadedAsset>('UploadedAsset', uploadedAssetSchema);
