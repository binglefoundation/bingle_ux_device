#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

// ObjC bridge that exposes the Swift BingleApns RCTEventEmitter to React Native
// (issue bingle_ux_rn#10). See BingleApns.swift for the implementation.
@interface RCT_EXTERN_MODULE (BingleApns, RCTEventEmitter)

RCT_EXTERN_METHOD(requestPermission)
RCT_EXTERN_METHOD(setBadgeCount:(nonnull NSNumber *)count)

@end
