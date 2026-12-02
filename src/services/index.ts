export { auth, db } from "./supabaseAuth";
export { supabase } from "./supabaseClient";
export {
  uploadCertificate,
  uploadProfilePicture,
  uploadShopImage,
  prepareReportPhoto,
  uploadHomeHeroImage,
  uploadChatMedia,
  type ChatMediaType,
  type UploadedChatMedia,
} from './supabaseStorage';
