import { AssetsView, AssetUploadDialog } from "@/services/assets/client";
import { AppDef, Message } from "@/planner-model";

export const assetsPage = AppDef.fragment((h, upload: boolean) => {
  return h.div.children(AssetsView(h), upload && AssetUploadDialog(h, Message.CloseAssetUpload()));
});
