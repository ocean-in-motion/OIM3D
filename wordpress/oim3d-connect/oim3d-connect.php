<?php
/**
 * Plugin Name: OIM3D Connect
 * Description: Connects this dealer site to the OIM3D photo app. Cars show up in the app, photos and 360 spins go straight onto each car's page.
 * Version: 1.0.1
 * Author: Ocean In Motion
 * Requires at least: 6.0
 * Requires PHP: 7.4
 * Requires Plugins: woocommerce
 * License: GPL-2.0-or-later
 */
if ( ! defined( 'ABSPATH' ) ) { exit; }

final class OIM3D_Connect {
	const V   = '1.0.1';
	const APP = 'https://ocean-in-motion.github.io/OIM3D/';
	const OPT = 'oim3d_keys'; // id => [ hash, name, user, made, used ]

	public static function boot() {
		add_action( 'admin_menu', [ __CLASS__, 'menu' ] );
		add_action( 'admin_post_oim3d_new', [ __CLASS__, 'new_key' ] );
		add_action( 'admin_post_oim3d_drop', [ __CLASS__, 'drop_key' ] );
		add_action( 'rest_api_init', [ __CLASS__, 'routes' ] );
		add_filter( 'rest_allowed_cors_headers', function ( $h ) { $h[] = 'X-OIM3D-Key'; return $h; } );
		add_action( 'woocommerce_after_single_product_summary', [ __CLASS__, 'on_product' ], 4 );
		add_shortcode( 'oim3d_spin', [ __CLASS__, 'shortcode' ] );
		add_action( 'before_woocommerce_init', function () { if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) { \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true ); } } );
	}

	/* ---------- Settings page: make or remove phone connections ---------- */
	public static function menu() {
		add_menu_page( 'OIM3D', 'OIM3D', 'manage_woocommerce', 'oim3d', [ __CLASS__, 'page' ], 'dashicons-camera', 56 );
	}
	private static function guard( $act ) {
		if ( ! current_user_can( 'manage_woocommerce' ) ) { wp_die( 'You can\'t change this.' ); }
		check_admin_referer( $act );
	}
	public static function new_key() {
		self::guard( 'oim3d_new' );
		$id     = strtolower( wp_generate_password( 8, false ) );
		$secret = wp_generate_password( 40, false );
		$keys   = get_option( self::OPT, [] );
		$keys[ $id ] = [ 'hash' => hash( 'sha256', $secret ), 'name' => sanitize_text_field( wp_unslash( $_POST['name'] ?? '' ) ) ?: 'Phone', 'user' => get_current_user_id(), 'made' => time(), 'used' => 0 ];
		update_option( self::OPT, $keys, false );
		set_transient( 'oim3d_show_' . get_current_user_id(), $id . '.' . $secret, 10 * MINUTE_IN_SECONDS );
		wp_safe_redirect( admin_url( 'admin.php?page=oim3d' ) );
		exit;
	}
	public static function drop_key() {
		$id = sanitize_key( $_POST['id'] ?? '' );
		self::guard( 'oim3d_drop_' . $id );
		$keys = get_option( self::OPT, [] );
		unset( $keys[ $id ] );
		update_option( self::OPT, $keys, false );
		wp_safe_redirect( admin_url( 'admin.php?page=oim3d' ) );
		exit;
	}
	public static function page() {
		$keys = get_option( self::OPT, [] );
		$slot = 'oim3d_show_' . get_current_user_id();
		$new  = get_transient( $slot );
		if ( $new ) { delete_transient( $slot ); }
		echo '<div class="wrap" style="max-width:760px"><h1>OIM3D</h1>';
		if ( ! class_exists( 'WooCommerce' ) ) { echo '<div class="notice notice-error"><p>OIM3D needs WooCommerce, which holds your cars. Turn it on first.</p></div></div>'; return; }
		if ( strpos( home_url(), 'https://' ) !== 0 ) { echo '<div class="notice notice-warning"><p>This site isn\'t using https. Phones will refuse to connect until it does.</p></div>'; }
		if ( $new ) {
			$code = rtrim( strtr( base64_encode( wp_json_encode( [ 'u' => esc_url_raw( rest_url() ), 'k' => $new, 'n' => get_bloginfo( 'name' ) ] ) ), '+/', '-_' ), '=' );
			$link = self::APP . '#connect=' . $code;
			echo '<div class="card" style="max-width:none"><h2>Connect your phone</h2><p>Scan this with your phone\'s camera, or copy the link and open it on your phone. For your safety it\'s shown only once.</p><div id="oim3d-qr" style="width:260px"></div><p><input id="oim3d-link" type="text" readonly class="large-text code" value="' . esc_attr( $link ) . '"></p><p><button type="button" class="button button-primary" id="oim3d-copy">Copy link</button></p><p class="description">Anyone with this link can add cars and photos to this site. Remove it below if a phone is lost.</p></div>';
			wp_print_script_tag( [ 'src' => plugins_url( 'qrcode.js', __FILE__ ) . '?v=' . self::V ] );
			wp_print_inline_script_tag( 'var l=document.getElementById("oim3d-link"),q=qrcode(0,"L");q.addData(l.value);q.make();document.getElementById("oim3d-qr").innerHTML=q.createSvgTag({cellSize:4,margin:8,scalable:true});document.getElementById("oim3d-copy").onclick=function(){l.select();if(navigator.clipboard){navigator.clipboard.writeText(l.value)}else{document.execCommand("copy")}this.textContent="Copied"};' );
		}
		echo '<h2>Add a phone</h2><form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="oim3d_new">';
		wp_nonce_field( 'oim3d_new' );
		echo '<p><label>Whose phone is it? <input type="text" name="name" class="regular-text" maxlength="60" required></label> <button class="button button-primary">Make a connection</button></p></form>';
		if ( $keys ) {
			echo '<h2>Connected phones</h2><table class="widefat striped"><thead><tr><th>Name</th><th>Added</th><th>Last used</th><th></th></tr></thead><tbody>';
			foreach ( $keys as $id => $k ) {
				echo '<tr><td>' . esc_html( $k['name'] ) . '</td><td>' . esc_html( wp_date( 'M j, Y', $k['made'] ) ) . '</td><td>' . esc_html( $k['used'] ? human_time_diff( $k['used'] ) . ' ago' : 'Not yet' ) . '</td><td><form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="oim3d_drop"><input type="hidden" name="id" value="' . esc_attr( $id ) . '">';
				wp_nonce_field( 'oim3d_drop_' . $id );
				echo '<button class="button">Remove</button></form></td></tr>';
			}
			echo '</tbody></table>';
		}
		echo '<h2>Where the 360 shows</h2><p>It appears on each car\'s page by itself, under the main photos. If your theme uses a custom layout, put <code>[oim3d_spin]</code> where you want it instead.</p></div>';
	}

	/* ---------- The app talks to these ---------- */
	public static function allowed( $req ) {
		if ( ! class_exists( 'WooCommerce' ) ) { return new WP_Error( 'oim3d_woo', 'WooCommerce is off', [ 'status' => 503 ] ); }
		$p    = explode( '.', (string) $req->get_header( 'x_oim3d_key' ), 2 );
		$keys = get_option( self::OPT, [] );
		$k    = $keys[ $p[0] ] ?? null;
		if ( ! $k || ! hash_equals( $k['hash'], hash( 'sha256', $p[1] ?? '' ) ) || ! user_can( $k['user'], 'manage_woocommerce' ) ) {
			return new WP_Error( 'oim3d_key', 'This phone isn\'t connected to the site', [ 'status' => 401 ] );
		}
		wp_set_current_user( $k['user'] );
		if ( time() - $k['used'] > 300 ) { $keys[ $p[0] ]['used'] = time(); update_option( self::OPT, $keys, false ); }
		return true;
	}
	public static function routes() {
		$r = function ( $path, $method, $fn ) { register_rest_route( 'oim3d/v1', $path, [ 'methods' => $method, 'callback' => [ __CLASS__, $fn ], 'permission_callback' => [ __CLASS__, 'allowed' ] ] ); };
		$r( '/ping', 'GET', 'ping' );
		$r( '/cars', 'GET', 'cars' );
		$r( '/cars', 'POST', 'add_car' );
		$r( '/cars/(?P<id>\d+)/photo', 'POST', 'photo' );
		$r( '/cars/(?P<id>\d+)/finish', 'POST', 'finish' );
	}
	public static function ping() { return [ 'ok' => true, 'name' => get_bloginfo( 'name' ), 'version' => self::V ]; }

	private static function vin( $p ) {
		foreach ( [ '_oim3d_vin', '_vin', 'vin', 'vin_number', '_vin_number' ] as $m ) { $v = $p->get_meta( $m ); if ( is_string( $v ) && $v !== '' ) { return $v; } }
		foreach ( $p->get_attributes() as $a ) { if ( $a instanceof WC_Product_Attribute && strtolower( $a->get_name() ) === 'vin' && ! $a->is_taxonomy() ) { return implode( ' ', $a->get_options() ); } }
		return '';
	}
	private static function out( $p ) {
		$spin = $p->get_meta( '_oim3d_spin' );
		return [
			'id' => $p->get_id(), 'name' => html_entity_decode( wp_strip_all_tags( $p->get_name() ), ENT_QUOTES, 'UTF-8' ), 'stock' => (string) $p->get_sku(), 'vin' => self::vin( $p ), 'status' => $p->get_status(),
			'photos' => ( $p->get_image_id() ? 1 : 0 ) + count( $p->get_gallery_image_ids() ), 'spin' => is_array( $spin ) ? count( $spin ) : 0,
			'thumb' => $p->get_image_id() ? (string) wp_get_attachment_image_url( $p->get_image_id(), 'medium' ) : '',
			'edit' => admin_url( 'post.php?post=' . $p->get_id() . '&action=edit' ), 'link' => get_permalink( $p->get_id() ),
		];
	}
	public static function cars( $req ) {
		$q = wc_get_products( [ 'limit' => 50, 'page' => max( 1, (int) $req['page'] ), 'paginate' => true, 'orderby' => 'date', 'order' => 'DESC', 'status' => [ 'publish', 'draft', 'pending', 'private', 'future' ], 'type' => array_diff( array_keys( wc_get_product_types() ), [ 'variation' ] ) ] );
		return [ 'cars' => array_map( [ __CLASS__, 'out' ], $q->products ), 'pages' => (int) $q->max_num_pages, 'total' => (int) $q->total ];
	}
	public static function add_car( $req ) {
		$name = sanitize_text_field( $req['name'] );
		$ref  = sanitize_key( $req['ref'] );
		$sku  = sanitize_text_field( $req['stock'] );
		$vin  = strtoupper( preg_replace( '/[^A-Za-z0-9]/', '', (string) $req['vin'] ) );
		if ( $name === '' || $ref === '' ) { return new WP_Error( 'oim3d_name', 'The car needs a name', [ 'status' => 400 ] ); }
		// Sending twice, or a car the dealer already added, must never make a duplicate.
		$found = get_posts( [ 'post_type' => 'product', 'post_status' => [ 'publish', 'draft', 'pending', 'private', 'future' ], 'fields' => 'ids', 'numberposts' => 1, 'meta_key' => '_oim3d_ref', 'meta_value' => $ref ] );
		if ( ! $found && $vin !== '' ) { $found = get_posts( [ 'post_type' => 'product', 'post_status' => [ 'publish', 'draft', 'pending', 'private', 'future' ], 'fields' => 'ids', 'numberposts' => 1, 'meta_query' => [ [ 'key' => [ '_oim3d_vin', '_vin', 'vin', 'vin_number', '_vin_number' ], 'compare_key' => 'IN', 'value' => $vin ] ] ] ); }
		$id = $found ? $found[0] : ( $sku !== '' ? wc_get_product_id_by_sku( $sku ) : 0 );
		if ( $id && ( $p = wc_get_product( $id ) ) ) { return self::out( $p ) + [ 'existed' => true ]; }
		$p = new WC_Product_Simple();
		$p->set_name( $name );
		$p->set_status( 'draft' );
		$p->set_sold_individually( true );
		if ( $sku !== '' ) { try { $p->set_sku( $sku ); } catch ( WC_Data_Exception $e ) { unset( $e ); } }
		if ( $vin !== '' ) { $p->update_meta_data( '_oim3d_vin', $vin ); }
		$p->update_meta_data( '_oim3d_ref', $ref );
		$p->save();
		return self::out( $p ) + [ 'existed' => false ];
	}
	public static function photo( $req ) {
		$p    = wc_get_product( (int) $req['id'] );
		$slot = (string) $req['slot'];
		if ( ! $p ) { return new WP_Error( 'oim3d_gone', 'That car isn\'t on the site anymore', [ 'status' => 404 ] ); }
		if ( ! preg_match( '/^(e(1[0-5]|[0-9])|c-[a-z]{2,12}|pano)$/', $slot ) ) { return new WP_Error( 'oim3d_slot', 'Unknown photo', [ 'status' => 400 ] ); }
		$body = $req->get_body();
		$info = strlen( $body ) <= 15 * MB_IN_BYTES ? @getimagesizefromstring( $body ) : false;
		if ( ! $info || $info[2] !== IMAGETYPE_JPEG ) { return new WP_Error( 'oim3d_photo', 'That isn\'t a photo this site can use', [ 'status' => 400 ] ); }
		$names = [ 'e' => 'exterior', 'c' => 'detail', 'p' => 'interior-360' ];
		$file  = sanitize_file_name( sanitize_title( $p->get_name() ) . '-' . $names[ $slot[0] ] . '-' . $slot . '.jpg' );
		$up    = wp_upload_bits( $file, null, $body );
		if ( ! empty( $up['error'] ) ) { return new WP_Error( 'oim3d_save', $up['error'], [ 'status' => 500 ] ); }
		require_once ABSPATH . 'wp-admin/includes/image.php';
		$id = wp_insert_attachment( [ 'post_mime_type' => 'image/jpeg', 'post_title' => $p->get_name() . ' ' . $slot, 'post_status' => 'inherit' ], $up['file'], $p->get_id(), true );
		if ( is_wp_error( $id ) ) { wp_delete_file( $up['file'] ); return $id; }
		if ( $slot === 'pano' ) { $keep = function () { return []; }; add_filter( 'intermediate_image_sizes_advanced', $keep ); add_filter( 'big_image_size_threshold', '__return_false' ); }
		wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $up['file'] ) );
		update_post_meta( $id, '_oim3d_slot', $slot );
		update_post_meta( $id, '_wp_attachment_image_alt', $p->get_name() . ', ' . sanitize_text_field( $req['label'] ) );
		return [ 'id' => $id ];
	}
	// Everything goes live in one step, so shoppers never see a half-finished set.
	public static function finish( $req ) {
		$p = wc_get_product( (int) $req['id'] );
		if ( ! $p ) { return new WP_Error( 'oim3d_gone', 'That car isn\'t on the site anymore', [ 'status' => 404 ] ); }
		$pid = $p->get_id();
		$own = [];
		foreach ( (array) $req['photos'] as $slot => $id ) {
			$id = (int) $id;
			if ( (int) wp_get_post_parent_id( $id ) === $pid && get_post_meta( $id, '_oim3d_slot', true ) === $slot ) { $own[ $slot ] = $id; }
		}
		if ( ! $own ) { return new WP_Error( 'oim3d_none', 'No photos arrived', [ 'status' => 400 ] ); }
		$spin = [];
		for ( $i = 0; $i < 16; $i++ ) { if ( isset( $own[ "e$i" ] ) ) { $spin[ $i ] = $own[ "e$i" ]; } }
		$main  = $own[ (string) $req['main'] ] ?? reset( $own );
		$shots = [];
		foreach ( $own as $slot => $id ) { // every other angle in the photo row, all of them in the spin
			if ( $id !== $main && $slot !== 'pano' && ( $slot[0] !== 'e' || count( $spin ) < 12 || (int) substr( $slot, 1 ) % 2 === 0 ) ) { $shots[] = $id; }
		}
		$old = array_filter( array_merge( [ $p->get_image_id() ], $p->get_gallery_image_ids() ), function ( $id ) { return $id && ! get_post_meta( $id, '_oim3d_slot', true ); } ); // the dealer's own photos stay, after ours
		$p->set_image_id( $main );
		$p->set_gallery_image_ids( array_values( array_unique( array_merge( $shots, $old ) ) ) );
		$p->update_meta_data( '_oim3d_spin', $spin );
		$v = (array) $req['view'];
		$p->update_meta_data( '_oim3d_pano', isset( $own['pano'] ) ? [ 'id' => $own['pano'], 'yaw' => (float) ( $v['yaw'] ?? 0 ), 'pitch' => (float) ( $v['pitch'] ?? 0 ), 'fov' => (float) ( $v['fov'] ?? 1.35 ) ] : '' );
		$p->save();
		foreach ( get_children( [ 'post_parent' => $pid, 'post_type' => 'attachment', 'fields' => 'ids', 'numberposts' => -1, 'meta_key' => '_oim3d_slot' ] ) as $id ) { if ( ! in_array( (int) $id, $own, true ) ) { wp_delete_attachment( $id, true ); } } // replaced shots
		clean_post_cache( $pid );
		do_action( 'litespeed_purge_post', $pid );
		return self::out( wc_get_product( $pid ) );
	}

	/* ---------- What shoppers see ---------- */
	private static $done = [];
	public static function on_product() { global $product; if ( $product instanceof WC_Product ) { echo self::view( $product, true ); } } // phpcs:ignore WordPress.Security.EscapeOutput
	public static function shortcode( $a ) { $a = shortcode_atts( [ 'id' => get_the_ID() ], $a ); $p = function_exists( 'wc_get_product' ) ? wc_get_product( (int) $a['id'] ) : null; return $p && ( $p->is_visible() || current_user_can( 'edit_post', $p->get_id() ) ) ? self::view( $p ) : ''; }
	private static function view( $p, $auto = false ) {
		$pid = $p->get_id();
		if ( isset( self::$done[ $pid ] ) ) { return ''; }
		$fr = [];
		foreach ( (array) $p->get_meta( '_oim3d_spin' ) as $i => $id ) { $big = $id ? wp_get_attachment_image_url( $id, 'large' ) : ''; if ( $big ) { $fr[] = [ 'a' => (int) $i * 22.5, 's' => wp_get_attachment_image_url( $id, 'medium' ), 'b' => $big, 'f' => wp_get_attachment_image_url( $id, 'full' ) ]; } }
		$pano = $p->get_meta( '_oim3d_pano' );
		$pu   = is_array( $pano ) ? wp_get_attachment_url( $pano['id'] ) : '';
		if ( count( $fr ) < 4 && ! $pu ) { return ''; }
		self::$done[ $pid ] = 1;
		wp_enqueue_script( 'oim3d', plugins_url( 'viewer.js', __FILE__ ), [], self::V, true );
		wp_enqueue_style( 'oim3d', plugins_url( 'viewer.css', __FILE__ ), [], self::V );
		$data = [ 'name' => $p->get_name(), 'spin' => count( $fr ) >= 4 ? $fr : [], 'pano' => $pu ? [ 'u' => $pu, 'yaw' => $pano['yaw'], 'pitch' => $pano['pitch'], 'fov' => $pano['fov'] ] : null ];
		return '<section class="oim3d alignwide"' . ( $auto ? ' data-auto' : '' ) . ' aria-label="360 view" data-oim3d="' . esc_attr( wp_json_encode( $data ) ) . '"></section>';
	}
}
OIM3D_Connect::boot();
