#import <React/RCTBridgeModule.h>

// ObjC bridge that exposes the Swift BingleFileStorage module to React Native
// (issues bingle_ux_rn#37 and bingle_ux_rn#143). See BingleFileStorage.swift for the implementation.
@interface RCT_EXTERN_MODULE (BingleFileStorage, NSObject)

RCT_EXTERN_METHOD(setProtectionClass:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(setExcludedFromBackup:(NSString *)path
                  excluded:(BOOL)excluded
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(protectionClass:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(isExcludedFromBackup:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
