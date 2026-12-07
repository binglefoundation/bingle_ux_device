# Adds the BingleNotificationService app extension target to the Xcode project
# (issue bingle_ux_rn#180, badge part 2) and embeds it in the bingle_ux app. Run once from
# the project root; it refuses to run again once the target exists:
#   bundle exec ruby scripts/add_notification_service_target.rb
require 'xcodeproj'

IOS_DIR = File.expand_path('../ios', __dir__)
PROJECT_PATH = File.join(IOS_DIR, 'bingle_ux.xcodeproj')
NAME = 'BingleNotificationService'

project = Xcodeproj::Project.open(PROJECT_PATH)
abort "#{NAME} already exists" if project.targets.any? { |t| t.name == NAME }
app = project.targets.find { |t| t.name == 'bingle_ux' } or abort 'no bingle_ux target'

extension = project.new_target(:app_extension, NAME, :ios, '15.1', nil, :swift)

group = project.main_group.new_group(NAME, NAME)
# Absolute paths, so each reference is made relative to its group's folder.
service = group.new_file(File.join(IOS_DIR, NAME, 'NotificationService.swift'))
group.new_file(File.join(IOS_DIR, NAME, 'Info.plist'))
group.new_file(File.join(IOS_DIR, NAME, "#{NAME}.entitlements"))
privacy = group.new_file(File.join(IOS_DIR, NAME, 'PrivacyInfo.xcprivacy'))

# The badge store is shared: the app stores its count, the extension adds to it.
app_group = project.main_group.children.find { |g| g.display_name == 'bingle_ux' } or abort 'no bingle_ux group'
store = app_group.new_file(File.join(IOS_DIR, 'bingle_ux', 'BingleBadgeStore.swift'))
app.add_file_references([store])
extension.add_file_references([service, store])
extension.add_resources([privacy])

extension.build_configurations.each do |config|
  config.build_settings.merge!(
    'CODE_SIGN_ENTITLEMENTS' => "#{NAME}/#{NAME}.entitlements",
    'CODE_SIGN_STYLE' => 'Automatic',
    'CURRENT_PROJECT_VERSION' => '$(BINGLE_BUILD_NUMBER)',
    'DEVELOPMENT_TEAM' => '$(BINGLE_DEVELOPMENT_TEAM)',
    'GENERATE_INFOPLIST_FILE' => 'NO',
    'INFOPLIST_FILE' => "#{NAME}/Info.plist",
    'IPHONEOS_DEPLOYMENT_TARGET' => '15.1',
    'MARKETING_VERSION' => '$(BINGLE_MARKETING_VERSION)',
    'PRODUCT_BUNDLE_IDENTIFIER' => '$(BINGLE_BUNDLE_ID).NotificationService',
    'PRODUCT_NAME' => '$(TARGET_NAME)',
    # The project's CC and LD wrap React Native's ccache scripts, found through
    # REACT_NATIVE_PATH, which the app takes from its Pods settings. The
    # extension has no pods, so it points at the same place directly.
    'REACT_NATIVE_PATH' => '$(SRCROOT)/../node_modules/react-native',
    'SKIP_INSTALL' => 'YES',
    'SWIFT_VERSION' => '5.0',
    'TARGETED_DEVICE_FAMILY' => '1,2'
  )
end

app.add_dependency(extension)
embed = app.new_copy_files_build_phase('Embed Foundation Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
embed.add_file_reference(extension.product_reference, true).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
# Embed before the script phases: after [CP] Embed Pods Frameworks, the
# archive build reports a dependency cycle.
app.build_phases.delete(embed)
resources_index = app.build_phases.index(app.resources_build_phase) or abort 'no Resources phase'
app.build_phases.insert(resources_index + 1, embed)

project.save
puts "Added #{NAME}"
